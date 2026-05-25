import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateDeliveryDayAndAreaDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  // See create DTO. Editing the prefix only affects FUTURE auto-gens —
  // existing customerCode values are never rewritten (locked decision 6).
  @IsOptional()
  @IsString()
  @MaxLength(8)
  codePrefix?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
