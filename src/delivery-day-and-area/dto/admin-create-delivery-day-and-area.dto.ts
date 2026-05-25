import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AdminCreateDeliveryDayAndAreaDto {
  @IsUUID()
  sellerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  // Mirrors the seller-facing DTO. See `CreateDeliveryDayAndAreaDto`.
  @IsOptional()
  @IsString()
  @MaxLength(8)
  codePrefix?: string;
}
