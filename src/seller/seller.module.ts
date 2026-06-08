import { Module } from '@nestjs/common';
import { AdminSellerController } from './controllers/admin-seller.controller';
import { AdminSellerService } from './services/admin-seller.service';
import { OnboardingController } from './controllers/onboarding.controller';
import { OnboardingService } from './services/onboarding.service';
import { SellerController } from './controllers/seller.controller';
import { SellerService } from './services/seller.service';
import { SubscriptionModule } from '../subscription/subscription.module';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [SubscriptionModule, WalletModule],
  controllers: [SellerController, AdminSellerController, OnboardingController],
  providers: [SellerService, AdminSellerService, OnboardingService],
})
export class SellerModule {}
