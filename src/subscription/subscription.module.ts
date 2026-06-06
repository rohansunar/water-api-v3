import { Module } from '@nestjs/common';
import { SubscriptionController } from './controllers/subscription.controller';
import { AdminSubscriptionController } from './controllers/admin-subscription.controller';
import { PlansController } from './controllers/plans.controller';
import { SubscriptionService } from './services/subscription.service';
import { AdminSubscriptionService } from './services/admin-subscription.service';
import { PlanAccessService } from './services/plan-access.service';
import { SubscriptionStartupService } from './services/subscription-startup.service';

@Module({
  controllers: [
    SubscriptionController,
    AdminSubscriptionController,
    PlansController,
  ],
  providers: [
    SubscriptionService,
    AdminSubscriptionService,
    PlanAccessService,
    SubscriptionStartupService,
  ],
  exports: [SubscriptionService, PlanAccessService],
})
export class SubscriptionModule {}
