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
        planType: subscription.plan.planType,
        displayName: subscription.plan.displayName,
        monthlyPrice: subscription.plan.monthlyPrice,
        yearlyPrice: subscription.plan.yearlyPrice,
        customerLimit: subscription.plan.customerLimit,
        canAccessRiderApp: subscription.plan.canAccessRiderApp,
        canAccessAccounts: subscription.plan.canAccessAccounts,
        canAccessStock: subscription.plan.canAccessStock,
      },
    };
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
      where: { planType: 'TRIAL', isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    if (!trialPlan) {
      throw new Error(
        'No active TRIAL plan found — seed subscription plans first',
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
