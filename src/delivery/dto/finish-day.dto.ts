import { IsISO8601, IsOptional, IsUUID } from 'class-validator';

export class FinishDayDto {
  @IsISO8601({ strict: true })
  date!: string;

  @IsOptional()
  @IsUUID()
  riderId?: string;
}
