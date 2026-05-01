import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BulkDeliveryDto } from './dto/bulk-delivery.dto';
import { CreateDeliveryDto } from './dto/create-delivery.dto';
import { ListDeliveryQueryDto } from './dto/list-delivery.dto';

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

    const date = parseDate(dto.date);
    const unitPrice = new Prisma.Decimal(dto.unitPrice ?? customer.pricePerJar);

    return this.prisma.delivery.upsert({
      where: { customerId_date: { customerId: customer.id, date } },
      create: {
        sellerId,
        customerId: customer.id,
        ...(dto.riderId ? { riderId: dto.riderId } : {}),
        date,
        quantity: dto.quantity,
        emptyReturned: dto.emptyReturned ?? 0,
        isSkipped: dto.isSkipped ?? false,
        unitPrice,
      },
      update: {
        ...(dto.riderId ? { riderId: dto.riderId } : {}),
        quantity: dto.quantity,
        emptyReturned: dto.emptyReturned ?? 0,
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

    const date = parseDate(dto.date);
    const customerIds = [...new Set(dto.items.map((i) => i.customerId))];
    const customers = await this.prisma.customer.findMany({
      where: { sellerId, id: { in: customerIds } },
    });
    const byId = new Map(customers.map((c) => [c.id, c]));
    const missing = customerIds.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown customer ids: ${missing.join(', ')}`);
    }

    const ops = dto.items.map((item) => {
      const customer = byId.get(item.customerId)!;
      const unitPrice = new Prisma.Decimal(item.unitPrice ?? customer.pricePerJar);
      return this.prisma.delivery.upsert({
        where: { customerId_date: { customerId: customer.id, date } },
        create: {
          sellerId,
          customerId: customer.id,
          ...(riderId ? { riderId } : {}),
          date,
          quantity: item.quantity,
          emptyReturned: item.emptyReturned ?? 0,
          isSkipped: item.isSkipped ?? false,
          unitPrice,
        },
        update: {
          ...(riderId ? { riderId } : {}),
          quantity: item.quantity,
          emptyReturned: item.emptyReturned ?? 0,
          isSkipped: item.isSkipped ?? false,
          unitPrice,
        },
      });
    });

    const results = await this.prisma.$transaction(ops);
    return { date: dto.date, riderId, count: results.length };
  }

  list(sellerId: string, q: ListDeliveryQueryDto) {
    const where: Prisma.DeliveryWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.riderId) where.riderId = q.riderId;
    if (q.date) {
      where.date = parseDate(q.date);
    } else if (q.from || q.to) {
      where.date = {};
      if (q.from) where.date.gte = parseDate(q.from);
      if (q.to) where.date.lte = parseDate(q.to);
    }
    return this.prisma.delivery.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }
}

function parseDate(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
