import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class BulkDeliveryItemDto {
  @IsUUID()
  customerId!: string;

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

export class BulkDeliveryDto {
  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsISO8601({ strict: true })
  date!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BulkDeliveryItemDto)
  items!: BulkDeliveryItemDto[];
}
