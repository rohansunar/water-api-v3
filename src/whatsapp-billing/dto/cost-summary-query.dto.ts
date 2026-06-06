import { IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO for querying cost summary
 * Supports date range filtering
 */
export class CostSummaryQueryDto {
  @IsOptional()
  @Type(() => Date)
  startDate?: Date;

  @IsOptional()
  @Type(() => Date)
  endDate?: Date;
}
