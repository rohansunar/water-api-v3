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
import { DayRange, dayRange, todayRange } from '../../utils/date-range.util';
import { Period, periodRange } from '../../utils/period-range.util';
import {
  deliverySnapshot,
  diffSnapshot,
} from '../../utils/audit-snapshot.util';
import { BulkDeliveryDto } from '../dto/bulk-delivery.dto';
import { CreateDeliveryDto } from '../dto/create-delivery.dto';
import { DeliverySummaryQueryDto } from '../dto/delivery-summary.dto';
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
    const { dayStart } = todayRange();
    const deliveryDateIso = dayStart.toISOString().slice(0, 10);

    const customer = await this.prisma.customer.findFirst({
      where: {
        id: dto.customerId,
        sellerId,
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    const existing = await this.prisma.delivery.findFirst({
      where: { sellerId, customerId: customer.id, deliveryDate: dayStart },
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
            deliveryDate: dayStart,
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

  async recordBulk(sellerId: string, dto: BulkDeliveryDto, actor: AuditActor) {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    const customerIds = [...new Set(dto.items.map((i) => i.customerId))];
    const countsByCustomerId = dto.items.reduce<Map<string, number>>((m, i) => {
      m.set(i.customerId, (m.get(i.customerId) ?? 0) + 1);
      return m;
    }, new Map());
    const duplicateCustomerIds = [...countsByCustomerId.entries()]
      .filter(([, count]) => count > 1)
      .map(([customerId]) => customerId);
    if (duplicateCustomerIds.length > 0) {
      throw new BadRequestException(
        `Duplicate customerId(s) in request: ${duplicateCustomerIds.join(', ')}`,
      );
    }

    const { dayStart } = todayRange();
    const deliveryDateIso = dayStart.toISOString().slice(0, 10);
    const alreadyRecorded = await this.prisma.delivery.findMany({
      where: {
        sellerId,
        customerId: { in: customerIds },
        deliveryDate: dayStart,
      },
      select: { customerId: true },
    });
    if (alreadyRecorded.length > 0) {
      const ids = [...new Set(alreadyRecorded.map((d) => d.customerId))];
      throw new BadRequestException(
        `Delivery already recorded for ${deliveryDateIso} for customer(s): ${ids.join(
          ', ',
        )}. You can update the existing deliveries instead.`,
      );
    }

    const customers = await this.prisma.customer.findMany({
      where: {
        sellerId,
        id: { in: customerIds },
        deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
      },
    });
    const byId = new Map(customers.map((c) => [c.id, c]));
    const missing = customerIds.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Unknown customer ids: ${missing.join(', ')}`,
      );
    }

    const { deliveryFeePct } = await this.platformFee.getActive();

    const created = await this.prisma.$transaction(async (tx) => {
      const rows: Delivery[] = [];
      for (const item of dto.items) {
        const customer = byId.get(item.customerId)!;
        const unitPrice = new Prisma.Decimal(
          item.unitPrice ?? customer.pricePerJar,
        );
        const isSkipped = item.isSkipped ?? false;
        const quantity = isSkipped
          ? 0
          : (item.quantity ?? customer.defaultQuantity);
        const platformFeeAmount = this.platformFee.feeFor(
          unitPrice.mul(quantity),
          deliveryFeePct,
        );

        let row: Delivery;
        try {
          row = await tx.delivery.create({
            data: {
              sellerId,
              customerId: customer.id,
              ...(dto.riderId ? { riderId: dto.riderId } : {}),
              deliveryDate: dayStart,
              quantity,
              emptyReturned: item.emptyReturned ?? quantity,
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
        rows.push(row);

        await this.ledger.recordDeliveryCharge(
          tx,
          sellerId,
          row.id,
          row.platformFeeAmount,
        );
      }

      await this.auditLog.recordMany(
        rows.map<AuditEvent>((row) => ({
          sellerId,
          entityType: AuditEntityType.DELIVERY,
          entityId: row.id,
          action: AuditAction.CREATED,
          actor,
          snapshot: deliverySnapshot(row),
        })),
        tx,
      );

      return rows;
    });

    return { riderId: dto.riderId, count: created.length };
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

  list(sellerId: string, q: ListDeliveryQueryDto) {
    const where: Prisma.DeliveryWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;

    const range = this.resolveDateFilter(q);
    if (range)
      where.deliveryDate = { gte: range.dayStart, lt: range.dayEndExclusive };

    return this.prisma.delivery.findMany({
      where,
      orderBy: [{ deliveryDate: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }

  async summary(sellerId: string, q: DeliverySummaryQueryDto) {
    const where: Prisma.DeliveryWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.deliveryDayAndAreaId) {
      where.customer = { deliveryDayAndAreaId: q.deliveryDayAndAreaId };
    }

    const range = this.resolveDateFilter(q);
    if (range)
      where.deliveryDate = { gte: range.dayStart, lt: range.dayEndExclusive };

    const deliveries = await this.prisma.delivery.findMany({
      where,
      select: {
        quantity: true,
        emptyReturned: true,
        isSkipped: true,
        unitPrice: true,
        platformFeeAmount: true,
      },
    });

    const totalJarsDelivered = deliveries.reduce((s, d) => s + d.quantity, 0);
    const emptyJarsCollected = deliveries.reduce(
      (s, d) => s + d.emptyReturned,
      0,
    );
    const skippedRecords = deliveries.filter((d) => d.isSkipped).length;
    const jarsRevenue = deliveries.reduce(
      (s, d) => s.plus(d.unitPrice.mul(d.quantity)),
      new Prisma.Decimal(0),
    );
    const platformFees = deliveries.reduce(
      (s, d) => s.plus(d.platformFeeAmount),
      new Prisma.Decimal(0),
    );

    return {
      range: this.describeRange(q, range),
      totalRecords: deliveries.length,
      skippedRecords,
      totalJarsDelivered,
      emptyJarsCollected,
      jarsRevenue: jarsRevenue.toFixed(2),
      platformFees: platformFees.toFixed(2),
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

  private describeRange(q: DateFilterInput, range: DayRange | null) {
    if (!range) return { type: 'all' as const };
    const fromIso = range.dayStart.toISOString().slice(0, 10);
    const toIso = new Date(range.dayEndExclusive.getTime() - 1)
      .toISOString()
      .slice(0, 10);
    if (q.period) {
      return { type: q.period, from: fromIso, to: toIso };
    }
    if (q.date) return { type: 'day' as const, from: fromIso, to: toIso };
    return { type: 'custom' as const, from: fromIso, to: toIso };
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
