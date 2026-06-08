import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdateSubscriptionPlanDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  yearlyPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  yearlyMonthlyEquivalent?: number;

  @IsOptional()
  @IsInt()
  customerLimit?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  features?: string[];

  @IsOptional()
  @IsBoolean()
  isTrial?: boolean;

  @IsOptional()
  @IsBoolean()
  isPopular?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  yearlySavingsPercent?: number;

  @IsOptional()
  @IsBoolean()
  canAccessRiderApp?: boolean;

  @IsOptional()
  @IsBoolean()
  canAccessAccounts?: boolean;

  @IsOptional()
  @IsBoolean()
  canAccessStock?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}
