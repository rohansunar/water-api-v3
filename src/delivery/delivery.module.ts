import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { PlatformFeeModule } from '../platform-fee/platform-fee.module';
import { AdminDeliveryController } from './controllers/admin-delivery.controller';
import { DeliveryController } from './controllers/delivery.controller';
import { AdminDeliveryService } from './services/admin-delivery.service';
import { DeliveryService } from './services/delivery.service';
import { FinishDayBatchService } from './services/finish-day-batch.service';
import { FinishDayChunkService } from './services/finish-day-chunk.service';
import { FinishDayPreviewService } from './services/finish-day-preview.service';
import { FinishDayProcessor } from './services/finish-day.processor';

// DeliveryModule — wires sync + async finish-day paths.
// Async path = FinishDayBatchService (producer) + FinishDayProcessor (worker)
// + FinishDayChunkService (per-chunk TX). The QueueModule is @Global so it
// does not need to be imported here.
@Module({
  imports: [AuditLogModule, PlatformFeeModule],
  controllers: [DeliveryController, AdminDeliveryController],
  providers: [
    DeliveryService,
    AdminDeliveryService,
    FinishDayBatchService,
    FinishDayChunkService,
    FinishDayPreviewService,
    FinishDayProcessor,
  ],
})
export class DeliveryModule {}
