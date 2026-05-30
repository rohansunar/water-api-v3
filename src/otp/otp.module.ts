import { Global, Module } from '@nestjs/common';
import { OtpService } from './services/otp.service';
import { SmsService } from './services/sms.service';

@Global()
@Module({
  providers: [OtpService, SmsService],
  exports: [OtpService, SmsService],
})
export class OtpModule {}
