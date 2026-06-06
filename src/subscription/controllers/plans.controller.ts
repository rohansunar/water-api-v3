import { Controller, Get } from '@nestjs/common';
import { IsPublic } from '../../auth/decorators/public.decorator';
import { SubscriptionService } from '../services/subscription.service';

@Controller('plans')
@IsPublic()
export class PlansController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get()
  getAllPlans() {
    return this.subscriptionService.getAllPlans();
  }
}
