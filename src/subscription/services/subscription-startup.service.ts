import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';

const DEFAULT_PLANS = [
  {
    name: 'Trial',
    monthlyPrice: new Prisma.Decimal('0.00'),
    yearlyPrice: new Prisma.Decimal('0.00'),
    yearlyMonthlyEquivalent: new Prisma.Decimal('0.00'),
    customerLimit: 100,
    canAccessRiderApp: false,
    canAccessAccounts: false,
    canAccessStock: false,
    features: [
      'Up to 100 customers',
      'Basic delivery, Sales and Invoice management',
      'Dashboard & records',
      'Products management',
    ],
    isTrial: true,
    isPopular: false,
    yearlySavingsPercent: 0,
    notes:
      'WhatsApp delivery, sales & invoice alerts included. Notifications sent only when customer wallet has sufficient balance.',
  },
  {
    name: 'Growth',
    monthlyPrice: new Prisma.Decimal('999.00'),
    yearlyPrice: new Prisma.Decimal('9999.00'),
    yearlyMonthlyEquivalent: new Prisma.Decimal('833'),
    customerLimit: 500,
    canAccessRiderApp: true,
    canAccessAccounts: true,
    canAccessStock: true,
    features: [
      'Up to 500 customers',
      'Basic delivery, Sales and Invoice management',
      'Dashboard & records',
      'Products management',
      'Rider app access',
      'Advanced accounts & billing',
      'Stock & inventory management',
      'Priority support',
    ],
    isTrial: false,
    isPopular: true,
    yearlySavingsPercent: 17,
    notes:
      'WhatsApp delivery, sales & invoice alerts included. Notifications sent only when customer wallet has sufficient balance.',
  },
  {
    name: 'Enterprise',
    monthlyPrice: new Prisma.Decimal('2999.00'),
    yearlyPrice: new Prisma.Decimal('29999.00'),
    yearlyMonthlyEquivalent: new Prisma.Decimal('2499'),
    customerLimit: -1,
    canAccessRiderApp: true,
    canAccessAccounts: true,
    canAccessStock: true,
    features: [
      'Unlimited customers',
      'Basic delivery, Sales and Invoice management',
      'Dashboard & records',
      'Products management',
      'Rider app access',
      'Advanced accounts & billing',
      'Stock & inventory management',
      'Priority support',
      'Dedicated account manager',
    ],
    isTrial: false,
    isPopular: false,
    yearlySavingsPercent: 17,
    notes:
      'WhatsApp delivery, sales & invoice alerts included. Notifications sent only when customer wallet has sufficient balance.',
  },
];

@Injectable()
export class SubscriptionStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SubscriptionStartupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    for (const plan of DEFAULT_PLANS) {
      const existing = await this.prisma.subscriptionPlan.findFirst({
        where: { name: plan.name, isActive: true },
      });

      if (!existing) {
        await this.prisma.subscriptionPlan.create({
          data: {
            ...plan,
          },
        });
        this.logger.log(`Created default plan: ${plan.name}`);
      }
    }
  }
}
