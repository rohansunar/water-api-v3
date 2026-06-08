import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { DashboardQueryDto } from '../dto/dashboard-query.dto';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(sellerId: string, q: DashboardQueryDto) {
    const range = this.resolveRange(q);

    const [deliveries, sales, payments, jarHoldResult, deliveryAreaCount] =
      await Promise.all([
        this.prisma.delivery.findMany({
          where: { sellerId, deliveryDate: range },
        }),
        this.prisma.sale.findMany({
          where: { sellerId, date: range },
        }),
        this.prisma.payment.findMany({
          where: { sellerId, createdAt: range },
        }),
        this.prisma.customer.aggregate({
          where: { sellerId },
          _sum: { jarBalance: true },
        }),
        this.prisma.deliveryDayAndArea.count({
          where: { sellerId, isActive: true },
        }),
      ]);

    const totalDelivered = deliveries.reduce((s, d) => s + d.quantity, 0);
    const totalEmpty = deliveries.reduce((s, d) => s + d.emptyReturned, 0);
    const skipped = deliveries.filter((d) => d.isSkipped).length;
    const accessoriesSold = sales.reduce((s, p) => s + p.quantity, 0);

    const jarsRevenue = deliveries.reduce(
      (s, d) => s.plus(d.unitPrice.mul(d.quantity)),
      new Prisma.Decimal(0),
    );
    const cashSales = sales
      .filter((s) => s.paymentType === PaymentType.CASH)
      .reduce((s, p) => s.plus(p.totalAmount), new Prisma.Decimal(0));
    const billSales = sales
      .filter((s) => s.paymentType === PaymentType.BILL)
      .reduce((s, p) => s.plus(p.totalAmount), new Prisma.Decimal(0));
    const paymentsTotal = payments.reduce(
      (s, p) => s.plus(p.amount),
      new Prisma.Decimal(0),
    );

    const jarsOnHold = jarHoldResult._sum.jarBalance ?? 0;

    return {
      range: this.describeRange(q),
      totalCustomersServed: deliveries.length,
      skippedCustomers: skipped,
      totalJarsDelivered: totalDelivered,
      emptyJarsCollected: totalEmpty,
      accessoriesSold,
      jarsRevenue: jarsRevenue.toFixed(2),
      cashSales: cashSales.toFixed(2),
      billSales: billSales.toFixed(2),
      paymentsCollected: paymentsTotal.toFixed(2),
      totalIncome: jarsRevenue.plus(cashSales).toFixed(2),
      totalEmptyJarsOnHold: jarsOnHold,
      deliveryAreaCount,
    };
  }

  private resolveRange(q: DashboardQueryDto): Prisma.DateTimeFilter {
    // Important: `date` columns store timestamps; filtering by an exact midnight Date
    // (i.e., equality) often returns zero results. Use start-of-day (inclusive) and
    // next-day start (exclusive) to cover the full day in UTC.
    if (q.date) {
      const start = parseDateStartUTC(q.date);
      return { gte: start, lt: nextDayStartUTC(start) };
    }

    if (q.from || q.to) {
      const range: Prisma.DateTimeFilter = {};
      if (q.from) range.gte = parseDateStartUTC(q.from);
      if (q.to) {
        const toStart = parseDateStartUTC(q.to);
        range.lt = nextDayStartUTC(toStart);
      }
      return range;
    }

    const todayStart = startOfDayUTC(new Date());
    return { gte: todayStart, lt: nextDayStartUTC(todayStart) };
  }

  private describeRange(q: DashboardQueryDto): string {
    if (q.date) return q.date;
    if (q.from && q.to) return `${q.from}..${q.to}`;
    if (q.from) return `${q.from}..`;
    if (q.to) return `..${q.to}`;
    return new Date().toISOString().slice(0, 10);
  }
}

function parseDateStartUTC(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  return startOfDayUTC(d);
}

function startOfDayUTC(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

function nextDayStartUTC(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1),
  );
}
