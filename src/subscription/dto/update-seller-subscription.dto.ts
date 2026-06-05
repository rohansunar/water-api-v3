import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

const PLAN_TYPES = ['TRIAL', 'GROWTH', 'ENTERPRISE'] as const;

export class UpdateSellerSubscriptionDto {
  @IsString()
  @IsIn(PLAN_TYPES)
  planType!: string;

  @IsOptional()
  @IsString()
  @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle?: string;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}
