import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreatePaymentDto } from '../dto/create-payment.dto';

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

  async record(sellerId: string, dto: CreatePaymentDto) {
    const method = dto.method ?? PaymentMethod.CASH;
    if (METHODS_REQUIRING_TXN_ID.has(method) && !dto.transactionId?.trim()) {
      throw new BadRequestException(
        `transactionId is required for ${method} payments`,
      );
    }

    const amount = new Prisma.Decimal(dto.amount);

    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, sellerId },
      select: { id: true, balance: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const invoice = await this.prisma.invoice.findFirst({
      where: { id: dto.invoiceId, sellerId, customerId: customer.id },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const totalAmount = invoice.totalAmount;
    const absTotal = totalAmount.abs();

    // Reject zero-amount payments
    if (amount.eq(0)) {
      throw new BadRequestException('Payment amount cannot be zero');
    }

    const existingPayments = await this.prisma.payment.findMany({
      where: { invoiceId: dto.invoiceId },
    });
    const alreadyPaid = existingPayments.reduce(
      (s, p) => s.plus(p.amount),
      new Prisma.Decimal(0),
    );

    // Credit invoice (negative total): we need payments ≥ |total| to fully settle.
    // Reject if already fully settled (alreadyPaid ≥ abs(total)).
    if (totalAmount.lt(0) && alreadyPaid.gte(absTotal)) {
      throw new BadRequestException(
        `Invoice credit already fully settled${
          alreadyPaid.gt(absTotal) ? ' (overpaid)' : ''
        }`,
      );
    }

    // Regular invoice (positive total): reject if already fully paid or overpaid.
    if (totalAmount.gt(0) && alreadyPaid.gte(totalAmount)) {
      throw new BadRequestException(
        `Invoice is already fully paid${
          alreadyPaid.gt(totalAmount) ? ' (overpaid)' : ''
        }`,
      );
    }

    const currentBalance = customer.balance;
    let newBalance: Prisma.Decimal;
    if (currentBalance.gte(0)) {
      newBalance = currentBalance.minus(amount);
    } else {
      newBalance = currentBalance.plus(amount);
    }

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

      const totalPaid = alreadyPaid.plus(amount);

      if (totalAmount.lt(0)) {
        if (totalPaid.gte(absTotal)) {
          await tx.invoice.update({
            where: { id: dto.invoiceId },
            data: { paidAt: new Date() },
          });
        }
      } else if (totalPaid.gte(totalAmount)) {
        await tx.invoice.update({
          where: { id: dto.invoiceId },
          data: { paidAt: new Date() },
        });
      }

      await tx.customer.update({
        where: { id: customer.id },
        data: { balance: newBalance },
      });

      return payment;
    });
  }
}
