import { Module } from '@nestjs/common';
import { AdminSellerController } from './controllers/admin-seller.controller';
import { AdminSellerService } from './services/admin-seller.service';
import { SellerController } from './controllers/seller.controller';
import { SellerService } from './services/seller.service';
import { SubscriptionModule } from '../subscription/subscription.module';

@Module({
  imports: [SubscriptionModule],
  controllers: [SellerController, AdminSellerController],
  providers: [SellerService, AdminSellerService],
})
export class SellerModule {}
