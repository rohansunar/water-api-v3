import {
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateSellerProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  businessName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  ownerName?: string;

  @IsOptional()
  @ValidateIf(
    (o: UpdateSellerProfileDto) =>
      o.email !== undefined && o.email !== null && o.email !== '',
  )
  @IsEmail({}, { message: 'Invalid email address' })
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  gstNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  tradeLicense?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  fssaiNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  pincode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  planType?: string;

  @IsOptional()
  @IsISO8601()
  expiryDate?: string;
}
