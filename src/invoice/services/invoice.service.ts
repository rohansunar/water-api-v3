import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { GenerateInvoiceDto } from '../dto/generate-invoice.dto';
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';

@Injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(sellerId: string, q: ListInvoiceQueryDto) {
    const where: Prisma.InvoiceWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.month) where.month = q.month;
    if (q.from) where.periodTo = { gte: dayStart(q.from) };
    if (q.to) where.periodFrom = { lte: dayStart(q.to) };
    return this.prisma.invoice.findMany({
      where,
      orderBy: [{ month: 'desc' }, { createdAt: 'desc' }],
      include: { customer: { select: { id: true, name: true, phone: true } } },
      take: 500,
    });
  }

  async getOne(sellerId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, sellerId },
      include: {
        customer: true,
        payments: { orderBy: { paymentDate: 'desc' } },
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return this.enrichWithLineItems(sellerId, invoice);
  }

  async getForCustomer(sellerId: string, customerId: string, month?: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const targetMonth = month ?? currentMonth();
    monthRange(targetMonth);

    const invoice = await this.prisma.invoice.findFirst({
      where: { sellerId, customerId, month: targetMonth },
      include: {
        customer: true,
        payments: { orderBy: { paymentDate: 'desc' } },
      },
    });
    if (!invoice) {
      throw new NotFoundException(
        `No invoice for customer in ${targetMonth} — generate it first`,
      );
    }
    return this.enrichWithLineItems(sellerId, invoice);
  }

  private async enrichWithLineItems<
    T extends {
      customerId: string;
      month: string;
      totalAmount: Prisma.Decimal;
      payments: { amount: Prisma.Decimal }[];
    },
  >(sellerId: string, invoice: T) {
    const { from, endExclusive } = monthRange(invoice.month);
    const [deliveries, sales] = await Promise.all([
      this.prisma.delivery.findMany({
        where: {
          sellerId,
          customerId: invoice.customerId,
          deliveryDate: { gte: from, lt: endExclusive },
        },
        orderBy: { deliveryDate: 'asc' },
      }),
      this.prisma.sale.findMany({
        where: {
          sellerId,
          customerId: invoice.customerId,
          paymentType: PaymentType.BILL,
          date: { gte: from, lt: endExclusive },
        },
        orderBy: { date: 'asc' },
        include: { product: { select: { id: true, name: true } } },
      }),
    ]);

    const paid = invoice.payments.reduce(
      (s, p) => s.plus(p.amount),
      new Prisma.Decimal(0),
    );
    const outstanding = invoice.totalAmount.minus(paid);

    return {
      ...invoice,
      lineItems: { deliveries, sales },
      paidTotal: paid.toFixed(2),
      outstanding: outstanding.toFixed(2),
    };
  }

  async generate(sellerId: string, dto: GenerateInvoiceDto) {
    const month = dto.month ?? currentMonth();
    const range = monthRange(month);

    const customers = dto.customerId
      ? await this.prisma.customer.findMany({
          where: { id: dto.customerId, sellerId },
        })
      : await this.prisma.customer.findMany({
          where: { sellerId, isActive: true },
        });

    if (dto.customerId && customers.length === 0) {
      throw new NotFoundException('Customer not found');
    }

    const built = await Promise.all(
      customers.map((c) => this.buildAndUpsert(sellerId, c.id, month, range)),
    );
    const invoices = built.filter(
      (i): i is NonNullable<typeof i> => i !== null,
    );
    const skipped = built.length - invoices.length;
    return { month, count: invoices.length, skipped, invoices };
  }

  async generateForCustomer(
    sellerId: string,
    customerId: string,
    month?: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const targetMonth = month ?? currentMonth();
    const invoice = await this.buildAndUpsert(
      sellerId,
      customerId,
      targetMonth,
      monthRange(targetMonth),
    );
    return {
      month: targetMonth,
      generated: invoice !== null,
      invoice,
    };
  }

  private async buildAndUpsert(
    sellerId: string,
    customerId: string,
    month: string,
    range: { from: Date; periodTo: Date; endExclusive: Date },
  ) {
    const { from, periodTo, endExclusive } = range;
    const [deliveries, sales, prevUnpaid] = await Promise.all([
      this.prisma.delivery.findMany({
        where: {
          sellerId,
          customerId,
          deliveryDate: { gte: from, lt: endExclusive },
        },
      }),
      this.prisma.sale.findMany({
        where: {
          sellerId,
          customerId,
          paymentType: PaymentType.BILL,
          date: { gte: from, lt: endExclusive },
        },
      }),
      this.prisma.invoice.findMany({
        where: { sellerId, customerId, month: { lt: month }, paidAt: null },
        include: { payments: true },
      }),
    ]);

    const jarsQuantity = deliveries.reduce((s, d) => s + d.quantity, 0);
    const jarsTotal = deliveries.reduce(
      (s, d) => s.plus(d.unitPrice.mul(d.quantity)),
      new Prisma.Decimal(0),
    );
    const productsTotal = sales.reduce(
      (s, p) => s.plus(p.totalAmount),
      new Prisma.Decimal(0),
    );
    const previousBalance = prevUnpaid.reduce((s, inv) => {
      const paid = inv.payments.reduce(
        (p, x) => p.plus(x.amount),
        new Prisma.Decimal(0),
      );
      return s.plus(inv.totalAmount.minus(paid));
    }, new Prisma.Decimal(0));

    const totalAmount = jarsTotal.plus(productsTotal).plus(previousBalance);

    if (
      deliveries.length === 0 &&
      sales.length === 0 &&
      previousBalance.isZero()
    ) {
      return null;
    }

    return this.prisma.invoice.upsert({
      where: { customerId_month: { customerId, month } },
      create: {
        sellerId,
        customerId,
        month,
        periodFrom: from,
        periodTo,
        jarsQuantity,
        jarsTotal,
        productsTotal,
        previousBalance,
        totalAmount,
      },
      update: {
        periodFrom: from,
        periodTo,
        jarsQuantity,
        jarsTotal,
        productsTotal,
        previousBalance,
        totalAmount,
      },
      include: { customer: { select: { id: true, name: true, phone: true } } },
    });
  }
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthRange(month: string): {
  from: Date;
  periodTo: Date;
  endExclusive: Date;
} {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) throw new BadRequestException(`Invalid month: ${month}`);
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const from = new Date(Date.UTC(year, monthIdx, 1));
  const periodTo = new Date(Date.UTC(year, monthIdx + 1, 0));
  const endExclusive = new Date(Date.UTC(year, monthIdx + 1, 1));
  return { from, periodTo, endExclusive };
}

function dayStart(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}
