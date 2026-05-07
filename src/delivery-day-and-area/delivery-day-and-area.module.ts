import { Module } from '@nestjs/common';
import { DeliveryDayAndAreaController } from './delivery-day-and-area.controller';
import { DeliveryDayAndAreaService } from './delivery-day-and-area.service';

@Module({
  controllers: [DeliveryDayAndAreaController],
  providers: [DeliveryDayAndAreaService],
})
export class DeliveryDayAndAreaModule {}
