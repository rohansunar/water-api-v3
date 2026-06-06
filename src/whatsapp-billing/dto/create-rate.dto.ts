import { IsDecimal, IsEnum, IsOptional, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';
import { WhatsAppMessageKind } from '@prisma/client';

/**
 * DTO for creating or updating WhatsApp message rates
 * Admin-only operation
 */
export class CreateRateDto {
  @IsEnum(WhatsAppMessageKind)
  kind: WhatsAppMessageKind;

  @IsDecimal({ decimal_digits: '2' })
  @Type(() => Number)
  pricePerMsg: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
