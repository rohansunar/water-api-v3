import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { CustomerController } from './controllers/customer.controller';
import { RiderCustomerController } from './controllers/rider-customer.controller';
import { CustomerService } from './services/customer.service';

@Module({
  imports: [AuditLogModule, SubscriptionModule],
  controllers: [CustomerController, RiderCustomerController],
  providers: [CustomerService],
})
export class CustomerModule {}
