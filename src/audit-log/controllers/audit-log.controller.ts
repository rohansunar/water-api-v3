import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { ListAuditLogQueryDto } from '../dto/list-audit-log.dto';
import { AuditLogService } from '../services/audit-log.service';

@Controller('seller/audit-logs')
@Roles(UserRole.SELLER)
export class AuditLogController {
  constructor(private readonly auditLogs: AuditLogService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListAuditLogQueryDto) {
    return this.auditLogs.listForSeller(user.sub, q);
  }
}
