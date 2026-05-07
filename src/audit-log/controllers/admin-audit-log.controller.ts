import { Controller, Get, Query } from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminListAuditLogQueryDto } from '../dto/admin-list-audit-log.dto';
import { AuditLogService } from '../services/audit-log.service';

@Controller('admin/audit-logs')
@Roles(ADMIN_ROLE)
export class AdminAuditLogController {
  constructor(private readonly auditLogs: AuditLogService) {}

  @Get()
  list(@Query() q: AdminListAuditLogQueryDto) {
    return this.auditLogs.listForAdmin(q);
  }
}
