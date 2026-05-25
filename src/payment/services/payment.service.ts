import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { ListPaymentQueryDto } from '../dto/list-payment.dto';

// Digital methods that must carry a `transactionId` so the seller can
// reconcile the payment against a bank/UPI/card statement. CASH and
// OTHER are exempt (no external reference exists).
const METHODS_REQUIRING_TXN_ID: ReadonlySet<PaymentMethod> = new Set([
  PaymentMethod.UPI,
  PaymentMethod.BANK_TRANSFER,
  PaymentMethod.CARD,
  PaymentMethod.CHEQUE,
]);

@Injectable()
export class PaymentService {
  constructor(private readonly prisma: PrismaService) {}

  // Lists payments. There is no `paymentDate` column anymore, so the
  // `from`/`to` window and ordering are based on `createdAt` (the moment
  // the payment was recorded). `to` is treated as inclusive of the whole
  // day by using an exclusive next-day upper bound.
  async list(sellerId: string, q: ListPaymentQueryDto) {
    const where: Prisma.PaymentWhereInput = { sellerId };
    if (q.customerId) where.customerId = q.customerId;
    if (q.from || q.to) {
      where.createdAt = {};
      if (q.from) where.createdAt.gte = dayStartUtc(q.from);
      if (q.to) where.createdAt.lt = nextDayStartUtc(q.to);
    }
    return this.prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      // customerCode included so payment list rows can display the
      // seller's Excel-style ID inline.
      include: {
        customer: {
          select: { id: true, customerCode: true, name: true, phone: true },
        },
      },
      take: 500,
    });
  }

  /**
   * Records a customer payment.
   *
   * Balance convention: a positive `Customer.balance` is money the
   * customer OWES the seller. Only an **invoice payment** (a payment
   * carrying an `invoiceId`) moves the running balance — it decrements
   * it by `amount`, so invoice payments are handled uniformly:
   *  - under-payment → balance stays positive (remainder still owed)
   *  - exact payment → balance reaches 0
   *  - over-payment  → balance goes negative (a credit for future bills)
   *
   * A payment with no `invoiceId` is recorded as a standalone row and
   * does NOT touch `Customer.balance`.
   *
   * The payment row, the (invoice-only) balance decrement and the
   * "fully paid" flag are written in a single transaction so a partial
   * failure can never leave the balance and the payment out of sync.
   */
  async record(sellerId: string, dto: CreatePaymentDto) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, sellerId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    if (dto.invoiceId) {
      const invoice = await this.prisma.invoice.findFirst({
        where: { id: dto.invoiceId, sellerId, customerId: customer.id },
        select: { id: true, paidAt: true },
      });
      if (!invoice)
        throw new NotFoundException('Invoice not found for this customer');
      // `paidAt` is set once cumulative payments cover the invoice total
      // (see `markInvoiceIfFullyPaid`). A fully paid invoice is settled —
      // reject further payments so we never store redundant rows against
      // it. Over-payment as customer credit is still possible by sending
      // the payment without an `invoiceId`.
      if (invoice.paidAt)
        throw new BadRequestException('Invoice is already fully paid');
    }

    const method = dto.method ?? PaymentMethod.CASH;
    if (METHODS_REQUIRING_TXN_ID.has(method) && !dto.transactionId?.trim()) {
      throw new BadRequestException(
        `transactionId is required for ${method} payments`,
      );
    }

    const amount = new Prisma.Decimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          sellerId,
          customerId: customer.id,
          invoiceId: dto.invoiceId,
          amount,
          method,
          transactionId: dto.transactionId?.trim() || null,
          note: dto.note,
        },
      });

      if (dto.invoiceId) {
        // Only an invoice payment reduces what the customer owes.
        // `decrement` is atomic and correct for partial / exact /
        // over-payment. A payment with no invoice leaves the balance
        // untouched.
        await tx.customer.update({
          where: { id: customer.id },
          data: { balance: { decrement: amount } },
        });
        await this.markInvoiceIfFullyPaid(tx, dto.invoiceId);
      }

      return payment;
    });
  }

  // Sets `Invoice.paidAt` once cumulative payments cover its total, and
  // (Phase 5) returns the period's `jarsReturned` to `Customer.jarBalance`.
  //
  // WHY pair the jarBalance write with `paidAt`:
  //  - We pick "full settlement" rather than "first payment" so jarBalance
  //    moves at most ONCE per invoice. Partial-payment-then-abandoned
  //    invoices cannot leave a stale jar-credit on the customer.
  //  - Doing it in the same tx as the `paidAt` flip means the two facts
  //    ("invoice closed" + "jarBalance reconciled") commit atomically.
  //  - We trust `invoice.jarsReturned` (snapshot frozen at generation by
  //    InvoiceService Phase 4) rather than re-aggregating Delivery rows,
  //    so a delivery edited after billing cannot retroactively change the
  //    adjustment.
  //
  // Runs inside the caller's transaction so the flag, the jarBalance
  // decrement and the payment that triggered them commit together.
  private async markInvoiceIfFullyPaid(
    tx: Prisma.TransactionClient,
    invoiceId: string,
  ) {
    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true },
    });
    if (!invoice || invoice.paidAt) return;
    const paid = invoice.payments.reduce(
      (s, p) => s.plus(p.amount),
      new Prisma.Decimal(0),
    );
    if (paid.gte(invoice.totalAmount)) {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { paidAt: new Date() },
      });
      // `jarsReturned === 0` is the common case (delivery-less customers
      // and invoices generated pre-Phase-1). Skip the write so we don't
      // emit no-op UPDATEs on the hot payment path.
      if (invoice.jarsReturned > 0) {
        await tx.customer.update({
          where: { id: invoice.customerId },
          data: { jarBalance: { decrement: invoice.jarsReturned } },
        });
      }
    }
  }
}

// Start of the given calendar day in UTC (inclusive lower bound).
function dayStartUtc(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw new BadRequestException(`Invalid date: ${value}`);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

// Start of the day AFTER the given calendar day in UTC, used as an
// exclusive upper bound so a `to` filter includes the whole day.
function nextDayStartUtc(value: string): Date {
  const d = dayStartUtc(value);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1),
  );
}
