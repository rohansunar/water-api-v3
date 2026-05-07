import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { ListPaymentQueryDto } from '../dto/list-payment.dto';

@Injectable()
export class PaymentService {
  constructor(private readonly prisma: PrismaService) {}

  async list(sellerId: string, q: ListPaymentQueryDto) {
    const where: Prisma.PaymentWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.from || q.to) {
      where.paymentDate = {};
      if (q.from) where.paymentDate.gte = parseDate(q.from);
      if (q.to) where.paymentDate.lte = parseDate(q.to);
    }
    return this.prisma.payment.findMany({
      where,
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      include: { customer: { select: { id: true, name: true, phone: true } } },
      take: 500,
    });
  }

  async record(sellerId: string, dto: CreatePaymentDto) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, sellerId },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    if (dto.invoiceId) {
      const invoice = await this.prisma.invoice.findFirst({
        where: { id: dto.invoiceId, sellerId, customerId: customer.id },
      });
      if (!invoice)
        throw new NotFoundException('Invoice not found for this customer');
    }

    const paymentDate = dto.paymentDate
      ? parseDate(dto.paymentDate)
      : todayUtc();
    const amount = new Prisma.Decimal(dto.amount);

    const payment = await this.prisma.payment.create({
      data: {
        sellerId,
        customerId: customer.id,
        invoiceId: dto.invoiceId,
        amount,
        paymentDate,
        note: dto.note,
      },
    });

    if (dto.invoiceId) {
      await this.markInvoiceIfFullyPaid(dto.invoiceId);
    }

    return payment;
  }

  private async markInvoiceIfFullyPaid(invoiceId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true },
    });
    if (!invoice || invoice.paidAt) return;
    const paid = invoice.payments.reduce(
      (s, p) => s.plus(p.amount),
      new Prisma.Decimal(0),
    );
    if (paid.gte(invoice.totalAmount)) {
      await this.prisma.invoice.update({
        where: { id: invoiceId },
        data: { paidAt: new Date() },
      });
    }
  }
}

function parseDate(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

function todayUtc(): Date {
  const d = new Date();
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}
