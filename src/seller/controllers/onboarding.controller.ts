import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { CompleteOnboardingStepDto } from '../dto/onboarding.dto';
import { OnboardingService } from '../services/onboarding.service';

@Controller('seller/onboarding')
@Roles(UserRole.SELLER)
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get('status')
  @HttpCode(HttpStatus.OK)
  getStatus(@CurrentUser() user: JwtPayload) {
    return this.onboarding.getStatus(user.sub);
  }

  @Post('complete-step')
  @HttpCode(HttpStatus.OK)
  completeStep(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CompleteOnboardingStepDto,
  ) {
    return this.onboarding.completeStep(user.sub, dto.step);
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  complete(@CurrentUser() user: JwtPayload) {
    return this.onboarding.complete(user.sub);
  }
}
