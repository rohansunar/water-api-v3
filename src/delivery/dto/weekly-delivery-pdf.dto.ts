import { IsOptional, IsUUID } from 'class-validator';

export class WeeklyDeliveryPdfDto {
  @IsUUID()
  deliveryDayAndAreaId!: string;
}
