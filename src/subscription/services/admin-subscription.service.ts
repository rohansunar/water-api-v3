import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SubscriptionBillingCycle } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateSubscriptionPlanDto } from '../dto/create-subscription-plan.dto';
import { UpdateSellerSubscriptionDto } from '../dto/update-seller-subscription.dto';
import { UpdateSubscriptionPlanDto } from '../dto/update-subscription-plan.dto';

@Injectable()
export class AdminSubscriptionService {
  constructor(private readonly prisma: PrismaService) {}

  async listPlans() {
    return this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPlan(dto: CreateSubscriptionPlanDto) {
    if (!dto.isTrial) {
      if (!dto.monthlyPrice || dto.monthlyPrice <= 0) {
        throw new BadRequestException(
          'Paid plans must have a positive monthly price',
        );
      }
      if (!dto.yearlyPrice || dto.yearlyPrice <= 0) {
        throw new BadRequestException(
          'Paid plans must have a positive yearly price',
        );
      }
    }

    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { name: dto.name },
    });
    if (existing) {
      throw new BadRequestException(
        `A plan named "${dto.name}" already exists`,
      );
    }

    return this.prisma.subscriptionPlan.create({
      data: {
        name: dto.name,
        monthlyPrice: new Prisma.Decimal(dto.monthlyPrice),
        yearlyPrice: new Prisma.Decimal(dto.yearlyPrice),
        yearlyMonthlyEquivalent: new Prisma.Decimal(
          dto.yearlyMonthlyEquivalent ?? 0,
        ),
        customerLimit: dto.customerLimit,
        features: dto.features,
        isTrial: dto.isTrial ?? false,
        isPopular: dto.isPopular ?? false,
        yearlySavingsPercent: dto.yearlySavingsPercent ?? 0,
        canAccessRiderApp: dto.canAccessRiderApp ?? false,
        canAccessAccounts: dto.canAccessAccounts ?? false,
        canAccessStock: dto.canAccessStock ?? false,
      },
    });
  }

  async updatePlan(id: string, dto: UpdateSubscriptionPlanDto) {
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Subscription plan not found');

    if (dto.name && dto.name !== existing.name) {
      const conflict = await this.prisma.subscriptionPlan.findUnique({
        where: { name: dto.name },
      });
      if (conflict) {
        throw new BadRequestException(
          `A plan named "${dto.name}" already exists`,
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.subscriptionPlan.update({
        where: { id },
        data: { isActive: false },
      });

      return tx.subscriptionPlan.create({
        data: {
          name: dto.name ?? existing.name,
          monthlyPrice:
            dto.monthlyPrice !== undefined
              ? new Prisma.Decimal(dto.monthlyPrice)
              : existing.monthlyPrice,
          yearlyPrice:
            dto.yearlyPrice !== undefined
              ? new Prisma.Decimal(dto.yearlyPrice)
              : existing.yearlyPrice,
          yearlyMonthlyEquivalent:
            dto.yearlyMonthlyEquivalent !== undefined
              ? new Prisma.Decimal(dto.yearlyMonthlyEquivalent)
              : existing.yearlyMonthlyEquivalent,
          customerLimit: dto.customerLimit ?? existing.customerLimit,
          features: dto.features ?? existing.features,
          isTrial: dto.isTrial ?? existing.isTrial,
          isPopular: dto.isPopular ?? existing.isPopular,
          yearlySavingsPercent:
            dto.yearlySavingsPercent ?? existing.yearlySavingsPercent,
          canAccessRiderApp:
            dto.canAccessRiderApp ?? existing.canAccessRiderApp,
          canAccessAccounts:
            dto.canAccessAccounts ?? existing.canAccessAccounts,
          canAccessStock: dto.canAccessStock ?? existing.canAccessStock,
          isActive: true,
        },
      });
    });

    return updated;
  }

  async getSellerSubscription(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { id: true },
    });
    if (!seller) throw new NotFoundException('Seller not found');

    return this.prisma.sellerSubscription.findFirst({
      where: {
        sellerId,
        status: {
          in: ['TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELLED'],
        },
      },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
  }

  async assignSubscription(sellerId: string, dto: UpdateSellerSubscriptionDto) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
    });
    if (!seller) throw new NotFoundException('Seller not found');

    const plan = await this.prisma.subscriptionPlan.findFirst({
      where: {
        name: dto.planName,
        isActive: true,
      },
    });
    if (!plan)
      throw new NotFoundException(
        `No active plan found with name "${dto.planName}"`,
      );

    const billingCycle =
      (dto.billingCycle as SubscriptionBillingCycle | undefined) ?? 'MONTHLY';
    const now = new Date();
    const currentSub = await this.prisma.sellerSubscription.findFirst({
      where: { sellerId, status: { in: ['TRIALING', 'ACTIVE'] } },
      include: { plan: true },
    });

    const isUpgrade = currentSub?.plan.isTrial && !plan.isTrial;

    let currentPeriodStart: Date;
    let currentPeriodEnd: Date;
    let priceAtRenewal: Prisma.Decimal;

    if (isUpgrade) {
      const remainingMs = currentSub.currentPeriodEnd.getTime() - now.getTime();
      const totalDays = Math.max(
        Math.ceil(
          (currentSub.currentPeriodEnd.getTime() -
            currentSub.currentPeriodStart.getTime()) /
            (1000 * 60 * 60 * 24),
        ),
        1,
      );
      const remainingDays = Math.max(
        Math.ceil(remainingMs / (1000 * 60 * 60 * 24)),
        1,
      );

      if (remainingDays < totalDays) {
        const periodPrice =
          billingCycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice;
        const proratedAmount = periodPrice.mul(remainingDays).div(totalDays);
        priceAtRenewal = new Prisma.Decimal(proratedAmount.toFixed(2));
        currentPeriodStart = now;
        currentPeriodEnd =
          billingCycle === 'YEARLY'
            ? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
            : new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
      } else {
        priceAtRenewal =
          billingCycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice;
        currentPeriodStart = now;
        currentPeriodEnd =
          billingCycle === 'YEARLY'
            ? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
            : new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
      }
    } else {
      priceAtRenewal =
        billingCycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice;
      currentPeriodStart = now;
      currentPeriodEnd =
        billingCycle === 'YEARLY'
          ? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
          : new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
    }

    const newSubscription = await this.prisma.$transaction(async (tx) => {
      if (currentSub) {
        await tx.sellerSubscription.update({
          where: { id: currentSub.id },
          data: {
            status: 'CANCELLED',
            cancelledAt: now,
            autoRenew: false,
          },
        });
      }

      await tx.sellerSubscription.updateMany({
        where: {
          sellerId,
          status: { in: ['TRIALING', 'ACTIVE'] },
        },
        data: {
          status: 'EXPIRED',
          autoRenew: false,
        },
      });

      return tx.sellerSubscription.create({
        data: {
          sellerId,
          subscriptionPlanId: plan.id,
          billingCycle,
          status: plan.isTrial ? 'TRIALING' : 'ACTIVE',
          currentPeriodStart,
          currentPeriodEnd,
          priceAtRenewal,
          autoRenew: dto.autoRenew ?? true,
        },
        include: { plan: true },
      });
    });

    return newSubscription;
  }
}
