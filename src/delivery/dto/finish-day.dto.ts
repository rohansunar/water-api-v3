import { IsOptional, IsUUID } from 'class-validator';

export class FinishDayDto {
  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsUUID()
  deliveryDayAndAreaId!: string;
}
