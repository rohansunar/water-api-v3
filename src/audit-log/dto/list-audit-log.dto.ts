import { IsEnum, IsISO8601, IsOptional, IsUUID } from 'class-validator';
import { AuditAction, AuditEntityType } from '@prisma/client';
import { PaginationQueryDto } from '../../utils/pagination.util';
import { Period } from '../../utils/period-range.util';

export class ListAuditLogQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(AuditEntityType)
  entityType?: AuditEntityType;

  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @IsOptional()
  @IsUUID()
  entityId?: string;

  @IsOptional()
  @IsEnum(Period)
  period?: Period;

  @IsOptional()
  @IsISO8601({ strict: true })
  periodOf?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}
