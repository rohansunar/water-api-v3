import { Module } from '@nestjs/common';
import { AdminPlatformFeeController } from './controllers/admin-platform-fee.controller';
import { PlatformFeeService } from './services/platform-fee.service';

@Module({
  controllers: [AdminPlatformFeeController],
  providers: [PlatformFeeService],
  exports: [PlatformFeeService],
})
export class PlatformFeeModule {}
