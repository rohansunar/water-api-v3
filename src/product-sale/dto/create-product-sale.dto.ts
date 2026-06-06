import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { PaymentType } from '@prisma/client';

export class CreateProductSaleDto {
  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsUUID()
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity!: number;

  @IsEnum(PaymentType)
  paymentType!: PaymentType;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @IsOptional()
  @IsBoolean()
  sendWhatsApp?: boolean;
}
