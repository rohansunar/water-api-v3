import { IsUUID, IsOptional } from 'class-validator';
import { ListAuditLogQueryDto } from './list-audit-log.dto';

export class AdminListAuditLogQueryDto extends ListAuditLogQueryDto {
  @IsOptional()
  @IsUUID()
  sellerId?: string;
}
