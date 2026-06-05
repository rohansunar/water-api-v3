import { Controller, Get } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { SubscriptionService } from '../services/subscription.service';

@Controller('seller/subscription')
@Roles(UserRole.SELLER)
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get()
  getCurrentSubscription(@CurrentUser() user: JwtPayload) {
    return this.subscriptionService.getCurrentSubscription(user.sub);
  }
}
