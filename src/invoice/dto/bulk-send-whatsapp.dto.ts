import { IsOptional, IsString, IsArray, Matches } from 'class-validator';

export class BulkSendWhatsAppDto {
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'month must be YYYY-MM format',
  })
  month?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customerIds?: string[];
}
