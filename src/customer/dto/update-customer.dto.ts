import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CUSTOMER_CODE_REGEX } from '../services/customer-code.util';

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(CUSTOMER_CODE_REGEX, {
    message: 'customerCode must match ^[A-Za-z0-9-]{1,32}$',
  })
  customerCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  nameLocal?: string;

  @IsOptional()
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'phone must be E.164 format' })
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  defaultQuantity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  pricePerJar?: number;

  @IsOptional()
  @IsUUID()
  deliveryDayAndAreaId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  routeOrder?: number;

  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
