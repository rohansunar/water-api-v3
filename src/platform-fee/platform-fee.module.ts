import { Module } from '@nestjs/common';
import { AdminPlatformFeeController } from './controllers/admin-platform-fee.controller';
import { PlatformFeeLedgerService } from './services/platform-fee-ledger.service';
import { PlatformFeeStartupService } from './services/platform-fee-startup.service';
import { PlatformFeeService } from './services/platform-fee.service';
import { SellerWalletService } from './services/seller-wallet.service';

@Module({
  controllers: [AdminPlatformFeeController],
  providers: [
    PlatformFeeService,
    PlatformFeeLedgerService,
    PlatformFeeStartupService,
    SellerWalletService,
  ],
  exports: [PlatformFeeService, PlatformFeeLedgerService, SellerWalletService],
})
export class PlatformFeeModule {}
