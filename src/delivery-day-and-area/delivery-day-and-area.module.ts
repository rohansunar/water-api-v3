import { Module } from '@nestjs/common';
import { AdminDeliveryDayAndAreaController } from './admin-delivery-day-and-area.controller';
import { AdminDeliveryDayAndAreaService } from './admin-delivery-day-and-area.service';
import { DeliveryDayAndAreaController } from './delivery-day-and-area.controller';
import { DeliveryDayAndAreaService } from './delivery-day-and-area.service';

@Module({
  controllers: [
    DeliveryDayAndAreaController,
    AdminDeliveryDayAndAreaController,
  ],
  providers: [DeliveryDayAndAreaService, AdminDeliveryDayAndAreaService],
})
export class DeliveryDayAndAreaModule {}
