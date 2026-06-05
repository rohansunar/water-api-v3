import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

const PLAN_TYPES = ['TRIAL', 'GROWTH', 'ENTERPRISE'] as const;

export class CreateSubscriptionPlanDto {
  @IsString()
  @IsIn(PLAN_TYPES)
  planType!: string;

  @IsString()
  displayName!: string;

  @IsNumber()
  @Min(0)
  monthlyPrice!: number;

  @IsNumber()
  @Min(0)
  yearlyPrice!: number;

  @IsInt()
  customerLimit!: number;

  @IsOptional()
  @IsBoolean()
  canAccessRiderApp?: boolean;

  @IsOptional()
  @IsBoolean()
  canAccessAccounts?: boolean;

  @IsOptional()
  @IsBoolean()
  canAccessStock?: boolean;
}
