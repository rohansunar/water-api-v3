import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  WhatsAppNotificationService,
  WhatsAppSendResult,
} from '../../whatsapp/services/whatsapp-notification.service';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsappNotification: WhatsAppNotificationService,
  ) {}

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
   * customer OWES the seller.
   *
   * Under the FIFO Payment Matching Algorithm (Phase 2):
   *  - ALL customer payments automatically flow to and settle the oldest
   *    unpaid invoices first in chronological order (`month` ascending).
   *  - A single lump-sum payment is distributed across multiple unpaid invoices
   *    by creating corresponding `Payment` records for each invoice's share.
   *  - Leftover credit (overpayments) after settling all unpaid invoices is
   *    allocated to the customer's latest invoice (so carrying balance credit is
   *    reconciled), or kept standalone if no invoices exist at all.
   *  - Decalring payment always decrements `Customer.balance` by `amount`.
   *  - Transactionally updates `paidAt` and reconciles `Customer.jarBalance`
   *    upon full settlement of each invoice.
   */
  async record(sellerId: string, dto: CreatePaymentDto) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, sellerId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const method = dto.method ?? PaymentMethod.CASH;
    if (METHODS_REQUIRING_TXN_ID.has(method) && !dto.transactionId?.trim()) {
      throw new BadRequestException(
        `transactionId is required for ${method} payments`,
      );
    }

    const amount = new Prisma.Decimal(dto.amount);

    const firstPayment = await this.prisma.$transaction(async (tx) => {
      // 1. Fetch all unpaid invoices for this customer, sorted chronologically (month ascending)
      const unpaidInvoices = await tx.invoice.findMany({
        where: { sellerId, customerId: customer.id, paidAt: null },
        orderBy: { month: 'asc' },
        include: { payments: true },
      });

      let remainingAmount = amount;
      const createdPayments: any[] = [];

      // 2. Distribute the payment across unpaid invoices using FIFO
      for (const invoice of unpaidInvoices) {
        if (remainingAmount.lte(0)) break;

        const paid = invoice.payments.reduce(
          (s, p) => s.plus(p.amount),
          new Prisma.Decimal(0),
        );
        const outstanding = invoice.totalAmount.minus(paid);

        if (outstanding.lte(0)) continue;

        const allocation = Prisma.Decimal.min(remainingAmount, outstanding);

        const pmt = await tx.payment.create({
          data: {
            sellerId,
            customerId: customer.id,
            invoiceId: invoice.id,
            amount: allocation,
            method,
            transactionId: dto.transactionId?.trim() || null,
            note: dto.note,
          },
        });
        createdPayments.push(pmt);

        remainingAmount = remainingAmount.minus(allocation);

        // 3. Mark the invoice as paid if fully settled
        if (paid.plus(allocation).gte(invoice.totalAmount)) {
          await tx.invoice.update({
            where: { id: invoice.id },
            data: { paidAt: new Date() },
          });
        }
      }

      // 4. Allocate any leftover credit to the latest invoice, or create standalone
      if (remainingAmount.gt(0)) {
        const latestInvoice = await tx.invoice.findFirst({
          where: { sellerId, customerId: customer.id },
          orderBy: { month: 'desc' },
        });

        if (latestInvoice) {
          const pmt = await tx.payment.create({
            data: {
              sellerId,
              customerId: customer.id,
              invoiceId: latestInvoice.id,
              amount: remainingAmount,
              method,
              transactionId: dto.transactionId?.trim() || null,
              note: dto.note,
            },
          });
          createdPayments.push(pmt);
        } else {
          const pmt = await tx.payment.create({
            data: {
              sellerId,
              customerId: customer.id,
              invoiceId: null,
              amount: remainingAmount,
              method,
              transactionId: dto.transactionId?.trim() || null,
              note: dto.note,
            },
          });
          createdPayments.push(pmt);
        }
      }

      // Fallback: If no payments were created (should never happen), create a standalone payment
      if (createdPayments.length === 0) {
        const pmt = await tx.payment.create({
          data: {
            sellerId,
            customerId: customer.id,
            invoiceId: null,
            amount,
            method,
            transactionId: dto.transactionId?.trim() || null,
            note: dto.note,
          },
        });
        createdPayments.push(pmt);
      }

      // 5. Decrement the customer's overall balance by the full payment amount
      await tx.customer.update({
        where: { id: customer.id },
        data: { balance: { decrement: amount } },
      });

      return createdPayments[0];
    });

    // Send WhatsApp receipt if requested (non-blocking)
    let whatsappResult: WhatsAppSendResult | undefined;
    if (dto.sendWhatsApp) {
      try {
        whatsappResult =
          await this.whatsappNotification.sendPaymentReceiptNotification(
            sellerId,
            firstPayment.id,
          );
      } catch (error) {
        whatsappResult = {
          success: false,
          status: 'FAILED',
          error: (error as Error).message,
        };
      }
    }

    return {
      payment: firstPayment,
      ...(whatsappResult && { whatsapp: whatsappResult }),
    };
  }

  /**
   * Send WhatsApp receipt notification for existing payment
   * Allows manual/retry sends after payment recording
   */
  async sendWhatsAppNotification(
    sellerId: string,
    paymentId: string,
  ): Promise<WhatsAppSendResult> {
    return this.whatsappNotification.sendPaymentReceiptNotification(
      sellerId,
      paymentId,
    );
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
