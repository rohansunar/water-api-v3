import { Module } from '@nestjs/common';
import { WalletService } from './services/wallet.service';
import { SellerWalletController } from './controllers/seller-wallet.controller';
import { AdminWalletController } from './controllers/admin-wallet.controller';
import { RazorpayModule } from '../razorpay/razorpay.module';

@Module({
  imports: [RazorpayModule],
  controllers: [SellerWalletController, AdminWalletController],
  providers: [WalletService],
  exports: [WalletService],
})
export class WalletModule {}
