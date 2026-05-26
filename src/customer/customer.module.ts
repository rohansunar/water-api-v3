import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { CustomerController } from './controllers/customer.controller';
import { RiderCustomerController } from './controllers/rider-customer.controller';
import { CustomerService } from './services/customer.service';

// CustomerModule — imports AuditLogModule so CustomerService can persist a
// jar-balance adjustment + audit row in a single transaction
// (Phase 6 of docs/jar-balance-implementation-phases.plan.md).
@Module({
  imports: [AuditLogModule],
  controllers: [CustomerController, RiderCustomerController],
  providers: [CustomerService],
})
export class CustomerModule {}
