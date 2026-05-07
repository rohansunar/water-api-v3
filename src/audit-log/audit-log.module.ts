import { Module } from '@nestjs/common';
import { AdminAuditLogController } from './controllers/admin-audit-log.controller';
import { AuditLogController } from './controllers/audit-log.controller';
import { AuditLogService } from './services/audit-log.service';

@Module({
  controllers: [AuditLogController, AdminAuditLogController],
  providers: [AuditLogService],
  exports: [AuditLogService],
})
export class AuditLogModule {}
