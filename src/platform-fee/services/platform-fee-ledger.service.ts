import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

const ZERO = new Prisma.Decimal(0);

function toMonthUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

@Injectable()
export class PlatformFeeLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async recordDeliveryCharge(tx: Prisma.TransactionClient, sellerId: string, deliveryId: string, amount: Prisma.Decimal) {
    if (amount.equals(ZERO)) return;
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'DELIVERY_CHARGE',
        amount,
        deliveryId,
        dedupeKey: `delivery:charge:${deliveryId}`,
      },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: amount } },
    });
  }

  async adjustDelivery(tx: Prisma.TransactionClient, sellerId: string, deliveryId: string, delta: Prisma.Decimal) {
    if (delta.equals(ZERO)) return;
    await tx.platformFeeLedgerEntry.create({
      data: { sellerId, kind: 'DELIVERY_ADJUSTMENT', amount: delta, deliveryId },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: delta } },
    });
  }

  async reverseDelivery(tx: Prisma.TransactionClient, sellerId: string, deliveryId: string, amount: Prisma.Decimal) {
    if (amount.equals(ZERO)) return;
    const delta = amount.mul(-1);
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'DELIVERY_REVERSAL',
        amount: delta,
        deliveryId,
        dedupeKey: `delivery:reversal:${deliveryId}`,
      },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: delta } },
    });
  }

  async recordSaleCharge(tx: Prisma.TransactionClient, sellerId: string, saleId: string, amount: Prisma.Decimal) {
    if (amount.equals(ZERO)) return;
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'SALE_CHARGE',
        amount,
        saleId,
        dedupeKey: `sale:charge:${saleId}`,
      },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: amount } },
    });
  }

  async adjustSale(tx: Prisma.TransactionClient, sellerId: string, saleId: string, delta: Prisma.Decimal) {
    if (delta.equals(ZERO)) return;
    await tx.platformFeeLedgerEntry.create({
      data: { sellerId, kind: 'SALE_ADJUSTMENT', amount: delta, saleId },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: delta } },
    });
  }

  async reverseSale(tx: Prisma.TransactionClient, sellerId: string, saleId: string, amount: Prisma.Decimal) {
    if (amount.equals(ZERO)) return;
    const delta = amount.mul(-1);
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'SALE_REVERSAL',
        amount: delta,
        saleId,
        dedupeKey: `sale:reversal:${saleId}`,
      },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: delta } },
    });
  }

  async ensureWhatsappMonthlyCharge(
    tx: Prisma.TransactionClient,
    sellerId: string,
    month: string,
    whatsappFee: Prisma.Decimal,
  ) {
    if (whatsappFee.equals(ZERO)) return;
    const existing = await tx.platformFeeLedgerEntry.findFirst({
      where: { sellerId, kind: 'WHATSAPP_MONTHLY_CHARGE', periodMonth: month },
      select: { id: true },
    });
    if (existing) return;

    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'WHATSAPP_MONTHLY_CHARGE',
        amount: whatsappFee,
        periodMonth: month,
        dedupeKey: `whatsapp:${sellerId}:${month}`,
      },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: whatsappFee } },
    });
  }

  async recordPayment(
    tx: Prisma.TransactionClient,
    sellerId: string,
    platformFeePaymentId: string,
    amount: Prisma.Decimal,
    paymentDate: Date,
  ) {
    if (amount.equals(ZERO)) return;
    const delta = amount.mul(-1);
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'PAYMENT',
        amount: delta,
        platformFeePaymentId,
        periodMonth: toMonthUtc(paymentDate),
        dedupeKey: `payment:${platformFeePaymentId}`,
      },
    });
    await tx.seller.update({
      where: { id: sellerId },
      data: { balance: { increment: delta } },
    });
  }
}
