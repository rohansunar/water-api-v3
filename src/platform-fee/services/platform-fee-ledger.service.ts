import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { SellerWalletService } from './seller-wallet.service';

const ZERO = new Prisma.Decimal(0);

function toMonthUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

@Injectable()
export class PlatformFeeLedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wallet: SellerWalletService,
  ) {}

  async recordDeliveryCharge(
    tx: Prisma.TransactionClient,
    sellerId: string,
    deliveryId: string,
    amount: Prisma.Decimal,
  ) {
    if (amount.equals(ZERO)) return;
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      amount,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'DELIVERY_CHARGE',
        amount,
        balanceBefore,
        balanceAfter,
        deliveryId,
        dedupeKey: `delivery:charge:${deliveryId}`,
      },
    });
  }

  async adjustDelivery(
    tx: Prisma.TransactionClient,
    sellerId: string,
    deliveryId: string,
    delta: Prisma.Decimal,
  ) {
    if (delta.equals(ZERO)) return;
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      delta,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'DELIVERY_ADJUSTMENT',
        amount: delta,
        balanceBefore,
        balanceAfter,
        deliveryId,
      },
    });
  }

  async reverseDelivery(
    tx: Prisma.TransactionClient,
    sellerId: string,
    deliveryId: string,
    amount: Prisma.Decimal,
  ) {
    if (amount.equals(ZERO)) return;
    const delta = amount.mul(-1);
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      delta,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'DELIVERY_REVERSAL',
        amount: delta,
        balanceBefore,
        balanceAfter,
        deliveryId,
        dedupeKey: `delivery:reversal:${deliveryId}`,
      },
    });
  }

  async recordSaleCharge(
    tx: Prisma.TransactionClient,
    sellerId: string,
    saleId: string,
    amount: Prisma.Decimal,
  ) {
    if (amount.equals(ZERO)) return;
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      amount,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'SALE_CHARGE',
        amount,
        balanceBefore,
        balanceAfter,
        saleId,
        dedupeKey: `sale:charge:${saleId}`,
      },
    });
  }

  async adjustSale(
    tx: Prisma.TransactionClient,
    sellerId: string,
    saleId: string,
    delta: Prisma.Decimal,
  ) {
    if (delta.equals(ZERO)) return;
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      delta,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'SALE_ADJUSTMENT',
        amount: delta,
        balanceBefore,
        balanceAfter,
        saleId,
      },
    });
  }

  async reverseSale(
    tx: Prisma.TransactionClient,
    sellerId: string,
    saleId: string,
    amount: Prisma.Decimal,
  ) {
    if (amount.equals(ZERO)) return;
    const delta = amount.mul(-1);
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      delta,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'SALE_REVERSAL',
        amount: delta,
        balanceBefore,
        balanceAfter,
        saleId,
        dedupeKey: `sale:reversal:${saleId}`,
      },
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

    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      whatsappFee,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'WHATSAPP_MONTHLY_CHARGE',
        amount: whatsappFee,
        balanceBefore,
        balanceAfter,
        periodMonth: month,
        dedupeKey: `whatsapp:${sellerId}:${month}`,
      },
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
    const { balanceBefore, balanceAfter } = await this.wallet.applyDelta(
      tx,
      sellerId,
      delta,
    );
    await tx.platformFeeLedgerEntry.create({
      data: {
        sellerId,
        kind: 'PAYMENT',
        amount: delta,
        balanceBefore,
        balanceAfter,
        platformFeePaymentId,
        periodMonth: toMonthUtc(paymentDate),
        dedupeKey: `payment:${platformFeePaymentId}`,
      },
    });
  }
}
