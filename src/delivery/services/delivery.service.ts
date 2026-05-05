import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BulkDeliveryDto } from '../dto/bulk-delivery.dto';
import { CreateDeliveryDto } from '../dto/create-delivery.dto';
import { FinishDayDto } from '../dto/finish-day.dto';
import { ListDeliveryQueryDto } from '../dto/list-delivery.dto';

@Injectable()
export class DeliveryService {
  constructor(private readonly prisma: PrismaService) {}

  async record(sellerId: string, dto: CreateDeliveryDto) {
    const customer = await this.prisma.customer.findFirst({ where: { id: dto.customerId, sellerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    if (dto.riderId) {
      const rider = await this.prisma.rider.findFirst({ where: { id: dto.riderId, sellerId } });
      if (!rider) throw new NotFoundException('Rider not found');
    }

    const unitPrice = new Prisma.Decimal(customer.pricePerJar);
    const quantity = dto.quantity ?? customer.defaultQuantity;
    const emptyReturned = dto.emptyReturned ?? quantity;

    return this.prisma.delivery.create({
      data: {
        sellerId,
        customerId: customer.id,
        ...(dto.riderId ? { riderId: dto.riderId } : {}),
        quantity,
        emptyReturned,
        isSkipped: dto.isSkipped ?? false,
        unitPrice,
      },
    });
  }

  async recordBulk(sellerId: string, dto: BulkDeliveryDto) {
    let riderId: string | undefined;
    if (dto.riderId) {
      const rider = await this.prisma.rider.findFirst({ where: { id: dto.riderId, sellerId } });
      if (!rider) throw new NotFoundException('Rider not found');
      riderId = rider.id;
    }

    const date = parseTimestamp(dto.date);
    const customerIds = [...new Set(dto.items.map((i) => i.customerId))];
    const customers = await this.prisma.customer.findMany({
      where: { sellerId, id: { in: customerIds } },
    });
    const byId = new Map(customers.map((c) => [c.id, c]));
    const missing = customerIds.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown customer ids: ${missing.join(', ')}`);
    }

    const data = dto.items.map((item) => {
      const customer = byId.get(item.customerId)!;
      const unitPrice = new Prisma.Decimal(item.unitPrice ?? customer.pricePerJar);
      return {
        sellerId,
        customerId: customer.id,
        ...(riderId ? { riderId } : {}),
        date,
        quantity: item.quantity,
        emptyReturned: item.emptyReturned ?? 0,
        isSkipped: item.isSkipped ?? false,
        unitPrice,
      };
    });

    const result = await this.prisma.delivery.createMany({ data });
    return { date: dto.date, riderId, count: result.count };
  }

  async finishDay(sellerId: string, dto: FinishDayDto) {
    if (dto.riderId) {
      const rider = await this.prisma.rider.findFirst({ where: { id: dto.riderId, sellerId } });
      if (!rider) throw new NotFoundException('Rider not found');
    }
    const { dayStart, dayEndExclusive } = dayRange(dto.date);

    const missing = await this.prisma.customer.findMany({
      where: {
        sellerId,
        isActive: true,
        deliveries: { none: { date: { gte: dayStart, lt: dayEndExclusive } } },
      },
    });

    console.log("Missing", missing)

    if (missing.length > 0) {
      await this.prisma.delivery.createMany({
        data: missing.map((c) => ({
          sellerId,
          customerId: c.id,
          ...(dto.riderId ? { riderId: dto.riderId } : {}),
          date: dayStart,
          quantity: c.defaultQuantity,
          emptyReturned: c.defaultQuantity,
          unitPrice: c.pricePerJar,
        })),
      });
    }

    const deliveries = await this.prisma.delivery.findMany({
      where: { sellerId, date: { gte: dayStart, lt: dayEndExclusive } },
    });
    const totalDelivered = deliveries.reduce((s, d) => s + d.quantity, 0);
    const totalEmpty = deliveries.reduce((s, d) => s + d.emptyReturned, 0);
    const skipped = deliveries.filter((d) => d.isSkipped).length;

    return {
      date: dto.date,
      defaultsAdded: missing.length,
      totalCustomers: deliveries.length,
      skippedCustomers: skipped,
      totalJarsDelivered: totalDelivered,
      emptyJarsCollected: totalEmpty,
    };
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
}

function parseTimestamp(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid date: ${value}`);
  return d;
}

function dayRange(value: string): { dayStart: Date; dayEndExclusive: Date } {
  const d = parseTimestamp(value);
  const dayStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayEndExclusive = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  return { dayStart, dayEndExclusive };
}
