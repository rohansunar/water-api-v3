import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AdminUpdateDeliveryDayAndAreaDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  // Mirrors the seller-facing DTO. See `UpdateDeliveryDayAndAreaDto`.
  @IsOptional()
  @IsString()
  @MaxLength(8)
  codePrefix?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
