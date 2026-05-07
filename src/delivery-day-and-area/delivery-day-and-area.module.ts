import { Module } from '@nestjs/common';
import { AdminDeliveryDayAndAreaController } from './controllers/admin-delivery-day-and-area.controller';
import { AdminDeliveryDayAndAreaService } from './services/admin-delivery-day-and-area.service';
import { DeliveryDayAndAreaController } from './controllers/delivery-day-and-area.controller';
import { DeliveryDayAndAreaService } from './services/delivery-day-and-area.service';

@Module({
  controllers: [
    DeliveryDayAndAreaController,
    AdminDeliveryDayAndAreaController,
  ],
  providers: [DeliveryDayAndAreaService, AdminDeliveryDayAndAreaService],
})
export class DeliveryDayAndAreaModule {}
