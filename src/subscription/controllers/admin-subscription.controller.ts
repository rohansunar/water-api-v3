import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminSubscriptionService } from '../services/admin-subscription.service';
import { CreateSubscriptionPlanDto } from '../dto/create-subscription-plan.dto';
import { UpdateSellerSubscriptionDto } from '../dto/update-seller-subscription.dto';
import { UpdateSubscriptionPlanDto } from '../dto/update-subscription-plan.dto';

@Controller('admin')
@Roles(ADMIN_ROLE)
export class AdminSubscriptionController {
  constructor(
    private readonly adminSubscriptionService: AdminSubscriptionService,
  ) {}

  @Get('subscription-plans')
  listPlans() {
    return this.adminSubscriptionService.listPlans();
  }

  @Post('subscription-plans')
  createPlan(@Body() dto: CreateSubscriptionPlanDto) {
    return this.adminSubscriptionService.createPlan(dto);
  }

  @Patch('subscription-plans/:planId')
  @HttpCode(HttpStatus.OK)
  updatePlan(
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body() dto: UpdateSubscriptionPlanDto,
  ) {
    return this.adminSubscriptionService.updatePlan(planId, dto);
  }

  @Get('sellers/:sellerId/subscription')
  getSellerSubscription(@Param('sellerId', ParseUUIDPipe) sellerId: string) {
    return this.adminSubscriptionService.getSellerSubscription(sellerId);
  }

  @Patch('sellers/:sellerId/subscription')
  assignSubscription(
    @Param('sellerId', ParseUUIDPipe) sellerId: string,
    @Body() dto: UpdateSellerSubscriptionDto,
  ) {
    return this.adminSubscriptionService.assignSubscription(sellerId, dto);
  }
}
