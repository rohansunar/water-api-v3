import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  AuditEntityType,
  Customer,
  Delivery,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { AuditLogService } from '../../audit-log/services/audit-log.service';
import { AuditActor, AuditEvent } from '../../audit-log/audit-log.types';
import { PlatformFeeService } from '../../platform-fee/services/platform-fee.service';
import { PlatformFeeLedgerService } from '../../platform-fee/services/platform-fee-ledger.service';
import {
  DayRange,
  dayRange,
  dayStart as toDayStart,
  todayRange,
} from '../../utils/date-range.util';
import { Period, periodRange } from '../../utils/period-range.util';
import { resolvePagination } from '../../utils/pagination.util';
import {
  deliverySnapshot,
  diffSnapshot,
} from '../../utils/audit-snapshot.util';
// Phase 2 of docs/jar-balance-implementation-phases.plan.md — every delivery
// write must keep Customer.jarBalance in sync inside the SAME transaction.
import { netJarChange } from '../../utils/jar-balance.util';
import { CreateDeliveryDto } from '../dto/create-delivery.dto';
import { FinishDayDto } from '../dto/finish-day.dto';
import { ListDeliveryQueryDto } from '../dto/list-delivery.dto';
import { UpdateDeliveryDto } from '../dto/update-delivery.dto';

type DeliveryRow = Pick<
  Prisma.DeliveryGetPayload<true>,
  'quantity' | 'emptyReturned' | 'isSkipped'
>;

interface DateFilterInput {
  date?: string;
  from?: string;
  to?: string;
  period?: Period;
  periodOf?: string;
}

@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly platformFee: PlatformFeeService,
    private readonly ledger: PlatformFeeLedgerService,
    private readonly auditLog: AuditLogService,
  ) {}

  async record(sellerId: string, dto: CreateDeliveryDto, actor: AuditActor) {
    const deliveryDate = dto.deliveryDate
      ? toDayStart(dto.deliveryDate)
      : todayRange().dayStart;
    const deliveryDateIso = deliveryDate.toISOString().slice(0, 10);

    const customer = await this.prisma.customer.findFirst({
      where: {
        id: dto.customerId,
        sellerId,
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    const existing = await this.prisma.delivery.findFirst({
      where: { sellerId, customerId: customer.id, deliveryDate },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        `Delivery already recorded for ${deliveryDateIso}.`,
      );
    }

    const unitPrice = new Prisma.Decimal(dto.unitPrice ?? customer.pricePerJar);
    const isSkipped = dto.isSkipped ?? false;
    const quantity = isSkipped ? 0 : (dto.quantity ?? customer.defaultQuantity);
    const emptyReturned = dto.emptyReturned ?? quantity;
    const { deliveryFeePct } = await this.platformFee.getActive();
    const platformFeeAmount = this.platformFee.feeFor(
      unitPrice.mul(quantity),
      deliveryFeePct,
    );

    return this.prisma.$transaction(async (tx) => {
      let created: Delivery;
      try {
        created = await tx.delivery.create({
          data: {
            sellerId,
            customerId: customer.id,
            ...(dto.riderId ? { riderId: dto.riderId } : {}),
            deliveryDate,
            quantity,
            emptyReturned,
            isSkipped,
            unitPrice,
            platformFeePct: deliveryFeePct,
            platformFeeAmount,
          },
        });
      } catch (err) {
        if ((err as { code?: string } | null)?.code === 'P2002') {
          throw new BadRequestException(
            `Delivery already recorded for ${deliveryDateIso}. You can update the existing delivery instead.`,
          );
        }
        throw err;
      }

      await this.ledger.recordDeliveryCharge(
        tx,
        sellerId,
        created.id,
        created.platformFeeAmount,
      );

      // Keep Customer.jarBalance in lockstep with the delivery. Atomic
      // `increment` avoids the read-modify-write race that would happen if
      // two riders recorded for the same customer on the same day.
      const balanceDelta = netJarChange({
        quantity: created.quantity,
        emptyReturned: created.emptyReturned,
        isSkipped: created.isSkipped,
      });
      if (balanceDelta !== 0) {
        await tx.customer.update({
          where: { id: customer.id },
          data: { jarBalance: { increment: balanceDelta } },
        });
      }

      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.DELIVERY,
          entityId: created.id,
          action: AuditAction.CREATED,
          actor,
          snapshot: deliverySnapshot(created),
        },
        tx,
      );

      return created;
    });
  }

  async finishDay(sellerId: string, dto: FinishDayDto, actor: AuditActor) {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);
    const { dayStart } = todayRange();
    const today = dayStart.toISOString().slice(0, 10);
    const { deliveryFeePct } = await this.platformFee.getActive();

    return this.prisma.$transaction(async (tx) => {
      const pending = await tx.customer.findMany({
        where: {
          sellerId,
          isActive: true,
          deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
          deliveries: {
            none: { deliveryDate: dayStart },
          },
        },
      });

      if (pending.length > 0) {
        const created: Delivery[] = [];
        for (const c of pending) {
          const row = await tx.delivery.create({
            data: this.buildDefaultRow(
              sellerId,
              c,
              deliveryFeePct,
              dayStart,
              dto.riderId,
            ),
          });
          created.push(row);

          await this.ledger.recordDeliveryCharge(
            tx,
            sellerId,
            row.id,
            row.platformFeeAmount,
          );
        }
        await this.auditLog.recordMany(
          created.map<AuditEvent>((row) => ({
            sellerId,
            entityType: AuditEntityType.DELIVERY,
            entityId: row.id,
            action: AuditAction.CREATED,
            actor,
            snapshot: deliverySnapshot(row),
          })),
          tx,
        );
      }

      const deliveries = await tx.delivery.findMany({
        where: {
          sellerId,
          deliveryDate: dayStart,
          customer: { deliveryDayAndAreaId: dto.deliveryDayAndAreaId },
        },
        select: { quantity: true, emptyReturned: true, isSkipped: true },
      });

      return this.summarize(
        today,
        pending.length,
        deliveries,
        dto.deliveryDayAndAreaId,
      );
    });
  }

  async update(
    sellerId: string,
    id: string,
    dto: UpdateDeliveryDto,
    actor: AuditActor,
  ) {
    const existing = await this.prisma.delivery.findFirst({
      where: { id, sellerId },
    });
    if (!existing) throw new NotFoundException('Delivery not found');

    const data: Prisma.DeliveryUpdateInput = {};
    const isSkipped = dto.isSkipped ?? existing.isSkipped;
    let nextQuantity = existing.quantity;
    let nextUnitPrice = existing.unitPrice;

    if (dto.isSkipped !== undefined) data.isSkipped = dto.isSkipped;

    if (isSkipped) {
      data.quantity = 0;
      nextQuantity = 0;
    } else if (dto.quantity !== undefined) {
      data.quantity = dto.quantity;
      nextQuantity = dto.quantity;
    }

    if (dto.emptyReturned !== undefined) {
      data.emptyReturned = dto.emptyReturned;
    }

    if (dto.unitPrice !== undefined) {
      nextUnitPrice = new Prisma.Decimal(dto.unitPrice);
      data.unitPrice = nextUnitPrice;
    }

    const recomputeFee =
      dto.quantity !== undefined ||
      dto.unitPrice !== undefined ||
      dto.isSkipped !== undefined;
    if (recomputeFee) {
      data.platformFeeAmount = this.platformFee.feeFor(
        nextUnitPrice.mul(nextQuantity),
        existing.platformFeePct,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.delivery.update({
        where: { id },
        data,
      });

      if (recomputeFee) {
        const delta = updated.platformFeeAmount.minus(
          existing.platformFeeAmount,
        );
        await this.ledger.adjustDelivery(tx, sellerId, id, delta);
      }

      // Re-sync Customer.jarBalance: revert the old row's contribution and
      // apply the new one in a single atomic step (net delta). Idempotent if
      // the edit is a no-op because `balanceDelta` collapses to 0.
      const balanceDelta =
        netJarChange({
          quantity: updated.quantity,
          emptyReturned: updated.emptyReturned,
          isSkipped: updated.isSkipped,
        }) - netJarChange(existing);
      if (balanceDelta !== 0) {
        await tx.customer.update({
          where: { id: existing.customerId },
          data: { jarBalance: { increment: balanceDelta } },
        });
      }

      const before = deliverySnapshot(existing);
      const after = deliverySnapshot(updated);
      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.DELIVERY,
          entityId: updated.id,
          action: AuditAction.UPDATED,
          actor,
          snapshot: after,
          changes: diffSnapshot(before, after),
        },
        tx,
      );

      return updated;
    });
  }

  async remove(sellerId: string, id: string, actor: AuditActor) {
    const existing = await this.prisma.delivery.findFirst({
      where: { id, sellerId },
    });
    if (!existing) throw new NotFoundException('Delivery not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.delivery.delete({ where: { id } });
      await this.ledger.reverseDelivery(
        tx,
        sellerId,
        id,
        existing.platformFeeAmount,
      );

      // Reverse the delivery's contribution to Customer.jarBalance. Mirror of
      // the increment in `record`: subtracting via `increment: -delta` keeps
      // the write path atomic and concurrency-safe.
      const balanceDelta = netJarChange(existing);
      if (balanceDelta !== 0) {
        await tx.customer.update({
          where: { id: existing.customerId },
          data: { jarBalance: { increment: -balanceDelta } },
        });
      }

      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.DELIVERY,
          entityId: id,
          action: AuditAction.DELETED,
          actor,
          snapshot: deliverySnapshot(existing),
        },
        tx,
      );
    });

    return { id, deleted: true };
  }

  async list(sellerId: string, q: ListDeliveryQueryDto) {
    // Seller delivery list is optimized for a "month-to-date" default view.
    // If the client provides no date filter, we return records from the 1st of
    // the current UTC month through the end of today (UTC). This makes the
    // mobile home screen useful without requiring query params.
    const params = resolvePagination({ limit: q.limit, skip: q.skip });

    const where: Prisma.DeliveryWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.isSkipped !== undefined) where.isSkipped = q.isSkipped;

    if (q.search) {
      const term = q.search.trim();
      where.customer = {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { nameLocal: { contains: term, mode: 'insensitive' } },
          { phone: { contains: term, mode: 'insensitive' } },
          { customerCode: { contains: term, mode: 'insensitive' } },
        ],
      };
    }

    const range = this.resolveDateFilter(q) ?? this.monthToTodayRangeUtc();
    where.deliveryDate = { gte: range.dayStart, lt: range.dayEndExclusive };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.delivery.findMany({
        where,
        orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
        skip: params.skip,
        take: params.limit,
        include: {
          customer: {
            select: { name: true, nameLocal: true, phone: true, customerCode: true },
          },
          rider: { select: { name: true } },
        },
      }),
      this.prisma.delivery.count({ where }),
    ]);

    return {
      data,
      skip: q.skip && q.skip > 0 ? q.skip : 0,
      limit: params.limit,
      total,
      hasMore: params.skip + data.length < total,
    };
  }

  private resolveDateFilter(q: DateFilterInput): DayRange | null {
    if (q.period) return periodRange(q.period, q.periodOf);
    if (q.date) return dayRange(q.date);
    if (q.from || q.to) {
      const start = q.from ? dayRange(q.from).dayStart : new Date(0);
      const end = q.to
        ? dayRange(q.to).dayEndExclusive
        : new Date(8640000000000000);
      return { dayStart: start, dayEndExclusive: end };
    }
    return null;
  }

  private monthToTodayRangeUtc(): DayRange {
    const { dayStart: todayStart, dayEndExclusive } = todayRange();
    const monthStart = new Date(
      Date.UTC(todayStart.getUTCFullYear(), todayStart.getUTCMonth(), 1),
    );
    return { dayStart: monthStart, dayEndExclusive };
  }

  private buildDefaultRow(
    sellerId: string,
    customer: Customer,
    deliveryFeePct: Prisma.Decimal,
    deliveryDate: Date,
    riderId?: string,
  ): Prisma.DeliveryUncheckedCreateInput {
    const platformFeeAmount = this.platformFee.feeFor(
      customer.pricePerJar.mul(customer.defaultQuantity),
      deliveryFeePct,
    );
    return {
      sellerId,
      customerId: customer.id,
      ...(riderId ? { riderId } : {}),
      deliveryDate,
      quantity: customer.defaultQuantity,
      emptyReturned: customer.defaultQuantity,
      isSkipped: false,
      unitPrice: customer.pricePerJar,
      platformFeePct: deliveryFeePct,
      platformFeeAmount,
    };
  }

  private summarize(
    date: string,
    defaultsAdded: number,
    deliveries: DeliveryRow[],
    deliveryDayAndAreaId: string,
  ) {
    const totalJarsDelivered = deliveries.reduce((s, d) => s + d.quantity, 0);
    const emptyJarsCollected = deliveries.reduce(
      (s, d) => s + d.emptyReturned,
      0,
    );
    const skippedCustomers = deliveries.filter((d) => d.isSkipped).length;
    return {
      date,
      deliveryDayAndAreaId,
      defaultsAdded,
      totalCustomers: deliveries.length,
      skippedCustomers,
      totalJarsDelivered,
      emptyJarsCollected,
    };
  }

  private async assertRiderInSeller(sellerId: string, riderId: string) {
    const rider = await this.prisma.rider.findFirst({
      where: { id: riderId, sellerId },
    });
    if (!rider) throw new NotFoundException('Rider not found');
  }
}
