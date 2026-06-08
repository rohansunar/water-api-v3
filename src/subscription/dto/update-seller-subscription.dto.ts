import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class UpdateSellerSubscriptionDto {
  @IsString()
  planName!: string;

  @IsOptional()
  @IsString()
  @IsIn(['MONTHLY', 'YEARLY'], {
    message: 'billingCycle must be MONTHLY or YEARLY',
  })
  billingCycle?: string;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}
