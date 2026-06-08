import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';

@Injectable()
export class SubscriptionService {
  constructor(private readonly prisma: PrismaService) {}

  async getCurrentSubscription(sellerId: string) {
    const subscription = await this.prisma.sellerSubscription.findFirst({
      where: {
        sellerId,
        status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] },
      },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });

    if (!subscription) {
      throw new NotFoundException('No active subscription found');
    }

    return {
      subscription: {
        id: subscription.id,
        status: subscription.status,
        billingCycle: subscription.billingCycle,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        priceAtRenewal: subscription.priceAtRenewal,
        autoRenew: subscription.autoRenew,
      },
      plan: {
        id: subscription.plan.id,
        name: subscription.plan.name,
        monthlyPrice: subscription.plan.monthlyPrice,
        yearlyPrice: subscription.plan.yearlyPrice,
        yearlyMonthlyEquivalent: subscription.plan.yearlyMonthlyEquivalent,
        customerLimit: subscription.plan.customerLimit,
        canAccessRiderApp: subscription.plan.canAccessRiderApp,
        canAccessAccounts: subscription.plan.canAccessAccounts,
        canAccessStock: subscription.plan.canAccessStock,
        isTrial: subscription.plan.isTrial,
        notes: subscription.plan.notes,
      },
    };
  }

  async getAllPlans() {
    const plans = await this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    const distinct = new Map<string, (typeof plans)[0]>();
    for (const plan of plans) {
      if (!distinct.has(plan.name)) {
        distinct.set(plan.name, plan);
      }
    }

    return Array.from(distinct.values()).map((plan) => {
      const monthlyPrice = Number(plan.monthlyPrice);
      const yearlyPrice = Number(plan.yearlyPrice);
      const yearlyMonthlyEquivalent = Number(plan.yearlyMonthlyEquivalent);

      return {
        id: plan.id,
        name: plan.name,
        monthlyPrice,
        yearlyPrice,
        yearlyMonthlyEquivalent,
        customerLimit: plan.customerLimit,
        canAccessRiderApp: plan.canAccessRiderApp,
        canAccessAccounts: plan.canAccessAccounts,
        canAccessStock: plan.canAccessStock,
        features: plan.features,
        yearlySavingsPercent: plan.yearlySavingsPercent,
        isPopular: plan.isPopular,
        isTrial: plan.isTrial,
        notes: plan.notes,
      };
    });
  }

  async ensureTrialSubscription(sellerId: string): Promise<void> {
    const existing = await this.prisma.sellerSubscription.findFirst({
      where: {
        sellerId,
        status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] },
      },
    });

    if (existing) return;

    const trialPlan = await this.prisma.subscriptionPlan.findFirst({
      where: { isTrial: true, isActive: true },
    });

    if (!trialPlan) {
      throw new Error(
        'No active trial plan found — seed subscription plans first',
      );
    }

    await this.prisma.sellerSubscription.create({
      data: {
        sellerId,
        subscriptionPlanId: trialPlan.id,
        billingCycle: 'MONTHLY',
        status: 'TRIALING',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date('2099-12-31T23:59:59Z'),
        priceAtRenewal: 0,
      },
    });
  }
}
