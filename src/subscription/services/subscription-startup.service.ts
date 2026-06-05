import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

const DEFAULT_PLANS = [
  {
    planType: 'TRIAL' as const,
    displayName: 'Trial',
    monthlyPrice: new Prisma.Decimal('0.00'),
    yearlyPrice: new Prisma.Decimal('0.00'),
    customerLimit: 100,
    canAccessRiderApp: false,
    canAccessAccounts: false,
    canAccessStock: false,
  },
  {
    planType: 'GROWTH' as const,
    displayName: 'Growth',
    monthlyPrice: new Prisma.Decimal('999.00'),
    yearlyPrice: new Prisma.Decimal('9999.00'),
    customerLimit: 500,
    canAccessRiderApp: true,
    canAccessAccounts: true,
    canAccessStock: true,
  },
  {
    planType: 'ENTERPRISE' as const,
    displayName: 'Enterprise',
    monthlyPrice: new Prisma.Decimal('2999.00'),
    yearlyPrice: new Prisma.Decimal('29999.00'),
    customerLimit: -1,
    canAccessRiderApp: true,
    canAccessAccounts: true,
    canAccessStock: true,
  },
];

@Injectable()
export class SubscriptionStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SubscriptionStartupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    for (const plan of DEFAULT_PLANS) {
      const existing = await this.prisma.subscriptionPlan.findFirst({
        where: { planType: plan.planType, isActive: true },
        orderBy: { effectiveFrom: 'desc' },
      });

      if (!existing) {
        await this.prisma.subscriptionPlan.create({
          data: {
            ...plan,
            effectiveFrom: new Date(),
          },
        });
        this.logger.log(`Created default plan: ${plan.planType}`);
      }
    }
  }
}
