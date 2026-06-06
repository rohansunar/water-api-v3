import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class UpdateSellerSubscriptionDto {
  @IsString()
  planName!: string;

  @IsOptional()
  @IsString()
  billingCycle?: string;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}
