import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateSubscriptionPlanDto {
  @IsString()
  name!: string;

  @IsNumber()
  @Min(0)
  monthlyPrice!: number;

  @IsNumber()
  @Min(0)
  yearlyPrice!: number;

  @IsInt()
  customerLimit!: number;

  @IsArray()
  @IsString({ each: true })
  features!: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  yearlyMonthlyEquivalent?: number;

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
