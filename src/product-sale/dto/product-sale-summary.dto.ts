import { IsEnum, IsISO8601, IsOptional, IsUUID } from 'class-validator';
import { PaymentType } from '@prisma/client';
import { Period } from '../../utils/period-range.util';

export class ProductSaleSummaryQueryDto {
  @IsOptional()
  @IsEnum(Period)
  period?: Period;

  @IsOptional()
  @IsISO8601({ strict: true })
  periodOf?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsEnum(PaymentType)
  paymentType?: PaymentType;
}
