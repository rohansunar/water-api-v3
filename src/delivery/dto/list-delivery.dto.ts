import { Transform, TransformFnParams } from 'class-transformer';
import { IsBoolean, IsISO8601, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../utils/pagination.util';

const toBoolean = ({ value }: TransformFnParams): unknown => {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
};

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
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isSkipped?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
