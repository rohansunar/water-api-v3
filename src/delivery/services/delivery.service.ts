import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Customer, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { dayRange, todayRange } from '../../utils/date-range.util';
import { BulkDeliveryDto } from '../dto/bulk-delivery.dto';
import { CreateDeliveryDto } from '../dto/create-delivery.dto';
import { FinishDayDto } from '../dto/finish-day.dto';
import { ListDeliveryQueryDto } from '../dto/list-delivery.dto';
import { UpdateDeliveryDto } from '../dto/update-delivery.dto';

type DeliveryRow = Pick<
  Prisma.DeliveryGetPayload<true>,
  'quantity' | 'emptyReturned' | 'isSkipped'
>;

@Injectable()
export class DeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  async record(sellerId: string, dto: CreateDeliveryDto) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: dto.customerId,
        sellerId,
        deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    const unitPrice = new Prisma.Decimal(dto.unitPrice ?? customer.pricePerJar);
    const isSkipped = dto.isSkipped ?? false;
    const quantity = isSkipped ? 0 : (dto.quantity ?? customer.defaultQuantity);
    const emptyReturned = dto.emptyReturned ?? quantity;

    return this.prisma.delivery.create({
      data: {
        sellerId,
        customerId: customer.id,
        ...(dto.riderId ? { riderId: dto.riderId } : {}),
        quantity,
        emptyReturned,
        isSkipped,
        unitPrice,
      },
    });
  }

  async recordBulk(sellerId: string, dto: BulkDeliveryDto) {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    const customerIds = [...new Set(dto.items.map((i) => i.customerId))];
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

    const data = dto.items.map((item) => {
      const customer = byId.get(item.customerId)!;
      const unitPrice = new Prisma.Decimal(
        item.unitPrice ?? customer.pricePerJar,
      );
      const isSkipped = item.isSkipped ?? false;
      const quantity = isSkipped
        ? 0
        : (item.quantity ?? customer.defaultQuantity);
      return {
        sellerId,
        customerId: customer.id,
        ...(dto.riderId ? { riderId: dto.riderId } : {}),
        quantity,
        emptyReturned: item.emptyReturned ?? quantity,
        isSkipped,
        unitPrice,
      };
    });

    const result = await this.prisma.delivery.createMany({ data });
    return { riderId: dto.riderId, count: result.count };
  }

  async finishDay(sellerId: string, dto: FinishDayDto) {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);
    const { dayStart, dayEndExclusive } = todayRange();
    const today = dayStart.toISOString().slice(0, 10);

    return this.prisma.$transaction(async (tx) => {
      const pending = await tx.customer.findMany({
        where: {
          sellerId,
          isActive: true,
          deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
          deliveries: {
            none: { date: { gte: dayStart, lt: dayEndExclusive } },
          },
        },
      });

      if (pending.length > 0) {
        await tx.delivery.createMany({
          data: pending.map((c) =>
            this.buildDefaultRow(sellerId, c, dto.riderId),
          ),
        });
      }

      const deliveries = await tx.delivery.findMany({
        where: {
          sellerId,
          date: { gte: dayStart, lt: dayEndExclusive },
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

  async update(sellerId: string, id: string, dto: UpdateDeliveryDto) {
    const existing = await this.prisma.delivery.findFirst({
      where: { id, sellerId },
    });
    if (!existing) throw new NotFoundException('Delivery not found');

    const data: Prisma.DeliveryUpdateInput = {};
    const isSkipped = dto.isSkipped ?? existing.isSkipped;

    if (dto.isSkipped !== undefined) data.isSkipped = dto.isSkipped;

    if (isSkipped) {
      data.quantity = 0;
    } else if (dto.quantity !== undefined) {
      data.quantity = dto.quantity;
    }

    if (dto.emptyReturned !== undefined) {
      data.emptyReturned = dto.emptyReturned;
    }

    return this.prisma.delivery.update({ where: { id }, data });
  }

  list(sellerId: string, q: ListDeliveryQueryDto) {
    const where: Prisma.DeliveryWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.date) {
      const { dayStart, dayEndExclusive } = dayRange(q.date);
      where.date = { gte: dayStart, lt: dayEndExclusive };
    } else if (q.from || q.to) {
      where.date = {};
      if (q.from) where.date.gte = dayRange(q.from).dayStart;
      if (q.to) where.date.lt = dayRange(q.to).dayEndExclusive;
    }
    return this.prisma.delivery.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }

  private buildDefaultRow(
    sellerId: string,
    customer: Customer,
    riderId?: string,
  ): Prisma.DeliveryCreateManyInput {
    return {
      sellerId,
      customerId: customer.id,
      ...(riderId ? { riderId } : {}),
      quantity: customer.defaultQuantity,
      emptyReturned: customer.defaultQuantity,
      isSkipped: false,
      unitPrice: customer.pricePerJar,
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
