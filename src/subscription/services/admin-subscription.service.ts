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

  private makeDecimal(
    value?: number | Prisma.Decimal | null,
  ): Prisma.Decimal | undefined {
    if (value === undefined || value === null) return undefined;
    if (value instanceof Prisma.Decimal) return value;
    return new Prisma.Decimal(value);
  }

  private buildPlanDataFromDto(dto: UpdateSubscriptionPlanDto, existing?: any) {
    return {
      monthlyPrice:
        dto.monthlyPrice !== undefined
          ? this.makeDecimal(dto.monthlyPrice)
          : existing?.monthlyPrice,
      yearlyPrice:
        dto.yearlyPrice !== undefined
          ? this.makeDecimal(dto.yearlyPrice)
          : existing?.yearlyPrice,
      yearlyMonthlyEquivalent:
        dto.yearlyMonthlyEquivalent !== undefined
          ? this.makeDecimal(dto.yearlyMonthlyEquivalent)
          : existing?.yearlyMonthlyEquivalent,
      customerLimit: dto.customerLimit ?? existing?.customerLimit,
      features: dto.features ?? existing?.features,
      isTrial: dto.isTrial ?? existing?.isTrial,
      isPopular: dto.isPopular ?? existing?.isPopular,
      yearlySavingsPercent:
        dto.yearlySavingsPercent ?? existing?.yearlySavingsPercent,
      canAccessRiderApp: dto.canAccessRiderApp ?? existing?.canAccessRiderApp,
      canAccessAccounts: dto.canAccessAccounts ?? existing?.canAccessAccounts,
      canAccessStock: dto.canAccessStock ?? existing?.canAccessStock,
      notes: dto.notes ?? existing?.notes,
    };
  }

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
        notes: dto.notes,
      },
    });
  }

  async updatePlan(id: string, dto: UpdateSubscriptionPlanDto) {
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Subscription plan not found');
    }

    const isRenaming = dto.name !== undefined && dto.name !== existing.name;

    if (isRenaming) {
      const conflict = await this.prisma.subscriptionPlan.findUnique({
        where: { name: dto.name },
      });
      if (conflict) {
        throw new BadRequestException(
          `A plan named "${dto.name}" already exists`,
        );
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.subscriptionPlan.update({
          where: { id },
          data: { isActive: false },
        });

        const newPlanData = this.buildPlanDataFromDto(dto, existing);
        await tx.subscriptionPlan.create({
          data: {
            name: dto.name!,
            ...newPlanData,
            isActive: true,
          },
        });
      });

      return { message: 'Subscription plan updated successfully' };
    }

    // Validate prices if provided
    if (
      dto.monthlyPrice !== undefined &&
      !existing.isTrial &&
      dto.monthlyPrice <= 0
    ) {
      throw new BadRequestException(
        'Paid plans must have a positive monthly price',
      );
    }
    if (
      dto.yearlyPrice !== undefined &&
      !existing.isTrial &&
      dto.yearlyPrice <= 0
    ) {
      throw new BadRequestException(
        'Paid plans must have a positive yearly price',
      );
    }

    const partial = this.buildPlanDataFromDto(dto, existing);
    const updateData: Prisma.SubscriptionPlanUpdateInput = {};

    // Only include keys that were actually provided in dto
    const fieldsToCopy: Array<keyof typeof partial> = [
      'monthlyPrice',
      'yearlyPrice',
      'yearlyMonthlyEquivalent',
      'customerLimit',
      'features',
      'isTrial',
      'isPopular',
      'yearlySavingsPercent',
      'canAccessRiderApp',
      'canAccessAccounts',
      'canAccessStock',
      'notes',
    ];

    for (const key of fieldsToCopy) {
      // @ts-ignore - dynamic assignment into update object
      if (dto[key as keyof UpdateSubscriptionPlanDto] !== undefined) {
        // @ts-ignore
        updateData[key] = partial[key];
      }
    }

    await this.prisma.subscriptionPlan.update({
      where: { id },
      data: updateData,
    });

    return { message: 'Subscription plan updated successfully' };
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
