import { Module } from '@nestjs/common';
import { AdminDeliveryController } from './controllers/admin-delivery.controller';
import { DeliveryController } from './controllers/delivery.controller';
import { AdminDeliveryService } from './services/admin-delivery.service';
import { DeliveryService } from './services/delivery.service';

@Module({
  controllers: [DeliveryController, AdminDeliveryController],
  providers: [DeliveryService, AdminDeliveryService],
})
export class DeliveryModule {}
