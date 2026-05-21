import { Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

// FinishDayPreviewDto — input for `POST /seller/deliveries/finish-day/preview`.
// Read-only: returns the planned rows + buckets + a stable previewHash. The
// list is paginated (exceptions-first); page 1 (skip 0 / omitted) additionally
// returns the FULL exceptions set + summary so the client can render tabs
// without paging through everything.
export class FinishDayPreviewDto {
  @IsUUID()
  deliveryDayAndAreaId!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  deliveryDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
