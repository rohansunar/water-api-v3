import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { PlatformFeeModule } from '../platform-fee/platform-fee.module';
import { AdminDeliveryController } from './controllers/admin-delivery.controller';
import { DeliveryController } from './controllers/delivery.controller';
import { AdminDeliveryService } from './services/admin-delivery.service';
import { DeliveryService } from './services/delivery.service';

@Module({
  imports: [AuditLogModule, PlatformFeeModule],
  controllers: [DeliveryController, AdminDeliveryController],
  providers: [DeliveryService, AdminDeliveryService],
})
export class DeliveryModule {}
