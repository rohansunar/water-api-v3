import {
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
  displayName?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  yearlyPrice?: number;

  @IsOptional()
  @IsInt()
  customerLimit?: number;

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
