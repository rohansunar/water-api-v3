import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class FinishDayDto {
  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  deliveryDayAndArea?: string;
}
