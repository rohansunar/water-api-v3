import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

const ZERO = new Prisma.Decimal(0);

export interface WalletDelta {
  balanceBefore: Prisma.Decimal;
  balanceAfter: Prisma.Decimal;
}

@Injectable()
export class SellerWalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getBalance(sellerId: string): Promise<Prisma.Decimal> {
    const wallet = await this.prisma.sellerWallet.findUnique({
      where: { sellerId },
      select: { balance: true },
    });
    return wallet?.balance ?? ZERO;
  }

  async applyDelta(
    tx: Prisma.TransactionClient,
    sellerId: string,
    amount: Prisma.Decimal,
  ): Promise<WalletDelta> {
    const updated = await tx.sellerWallet.upsert({
      where: { sellerId },
      create: { sellerId, balance: amount },
      update: { balance: { increment: amount } },
      select: { balance: true },
    });
    const balanceAfter = updated.balance;
    const balanceBefore = balanceAfter.minus(amount);
    return { balanceBefore, balanceAfter };
  }
}
