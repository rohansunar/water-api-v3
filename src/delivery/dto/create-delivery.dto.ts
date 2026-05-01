import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateDeliveryDto {
  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsISO8601({ strict: true })
  date!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  quantity!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  emptyReturned?: number;

  @IsOptional()
  @IsBoolean()
  isSkipped?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;
}
