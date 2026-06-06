import { IsEnum, IsOptional, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { WhatsAppMessageKind, WhatsAppMessageStatus } from '@prisma/client';

/**
 * DTO for querying WhatsApp message logs
 * Supports filtering by kind, status, date range, and pagination
 */
export class MessageQueryDto {
  @IsOptional()
  @IsEnum(WhatsAppMessageKind)
  kind?: WhatsAppMessageKind;

  @IsOptional()
  @IsEnum(WhatsAppMessageStatus)
  status?: WhatsAppMessageStatus;

  @IsOptional()
  @Type(() => Date)
  startDate?: Date;

  @IsOptional()
  @Type(() => Date)
  endDate?: Date;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  limit?: number;
}
