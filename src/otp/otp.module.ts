import { Global, Module } from '@nestjs/common';
import { OtpService } from './services/otp.service';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';

@Global()
@Module({
  imports: [WhatsAppModule],
  providers: [OtpService],
  exports: [OtpService],
})
export class OtpModule {}
