import { IsOptional, IsBoolean } from 'class-validator';

export class SendWhatsAppQueryDto {
  @IsOptional()
  @IsBoolean()
  sendWhatsApp?: boolean;
}
