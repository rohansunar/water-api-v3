import { IsEnum, IsISO8601, IsOptional, IsUUID } from 'class-validator';
import { Period } from '../../utils/period-range.util';
import { PaginationQueryDto } from '../../utils/pagination.util';

export class ListDeliveryQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @IsOptional()
  @IsEnum(Period)
  period?: Period;

  @IsOptional()
  @IsISO8601({ strict: true })
  periodOf?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  riderId?: string;
}
