import { Module } from '@nestjs/common';
import { AdminPlatformFeeController } from './controllers/admin-platform-fee.controller';
import { PlatformFeeLedgerService } from './services/platform-fee-ledger.service';
import { PlatformFeeService } from './services/platform-fee.service';

@Module({
  controllers: [AdminPlatformFeeController],
  providers: [PlatformFeeService, PlatformFeeLedgerService],
  exports: [PlatformFeeService, PlatformFeeLedgerService],
})
export class PlatformFeeModule {}
