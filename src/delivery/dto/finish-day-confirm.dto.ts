import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';

// One seller-edited row. Only the changed fields are sent; everything else
// resolves from the customer default in the worker (resolveDeliveryPlan).
export class FinishDayOverrideDto {
  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  quantity?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  emptyReturned?: number;

  @IsOptional()
  @IsBoolean()
  isSkipped?: boolean;
}

// FinishDayConfirmDto — input for `POST /seller/deliveries/finish-day/confirm`.
// `previewHash` is the hash returned by the matching preview call; the server
// recomputes it from the CURRENT targeting set and rejects with 409
// PREVIEW_STALE if the plan changed underneath the seller.
export class FinishDayConfirmDto {
  @IsUUID()
  deliveryDayAndAreaId!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  deliveryDate?: string;

  @IsString()
  @Length(1, 128)
  previewHash!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => FinishDayOverrideDto)
  overrides?: FinishDayOverrideDto[];

  @IsOptional()
  @IsString()
  @Length(8, 64)
  idempotencyKey?: string;
}
