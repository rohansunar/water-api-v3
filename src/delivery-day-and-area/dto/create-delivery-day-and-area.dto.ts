import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDeliveryDayAndAreaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  // Optional prefix used by CustomerService to auto-generate
  // customerCode (e.g. "P" → "P0001"). When absent, customers in this
  // area must supply customerCode manually or it stays NULL.
  @IsOptional()
  @IsString()
  @MaxLength(8)
  codePrefix?: string;
}
