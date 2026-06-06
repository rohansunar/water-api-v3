import { Injectable } from '@nestjs/common';
import { SubscriptionPlan } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  planCustomerLimitReached,
  planFeatureDisabled,
} from '../subscription.errors';

@Injectable()
export class PlanAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlanSnapshot(sellerId: string): Promise<SubscriptionPlan | null> {
    const sub = await this.prisma.sellerSubscription.findFirst({
      where: {
        sellerId,
        status: { in: ['TRIALING', 'ACTIVE'] },
      },
      include: { plan: true },
    });
    return sub?.plan ?? null;
  }

  async assertWithinCustomerLimit(
    sellerId: string,
    requestedNewCount: number,
  ): Promise<void> {
    const plan = await this.getPlanSnapshot(sellerId);
    if (!plan) {
      throw planFeatureDisabled('CUSTOMER_CREATE', 'NONE');
    }

    if (plan.customerLimit < 0) return;

    const activeCount = await this.prisma.customer.count({
      where: { sellerId, isActive: true },
    });

    if (activeCount + requestedNewCount > plan.customerLimit) {
      throw planCustomerLimitReached(
        plan.planType,
        plan.customerLimit,
        activeCount,
      );
    }
  }

  async assertFeatureEnabled(
    sellerId: string,
    featureCode: 'WHATSAPP' | 'RIDER_APP' | 'ACCOUNTS' | 'STOCK',
  ): Promise<void> {
    const plan = await this.getPlanSnapshot(sellerId);
    if (!plan) {
      throw planFeatureDisabled(featureCode, 'NONE');
    }

    const featureMap: Record<string, keyof SubscriptionPlan> = {
      WHATSAPP: 'canAccessWhatsApp',
      RIDER_APP: 'canAccessRiderApp',
      ACCOUNTS: 'canAccessAccounts',
      STOCK: 'canAccessStock',
    };

    const field = featureMap[featureCode];
    if (!field) return;

    if (!plan[field]) {
      throw planFeatureDisabled(featureCode, plan.planType);
    }
  }
}
