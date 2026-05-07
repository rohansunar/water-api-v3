import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  quantity?: number;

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

  @IsUUID()
  deliveryDayAndAreaId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BulkDeliveryItemDto)
  items!: BulkDeliveryItemDto[];
}
