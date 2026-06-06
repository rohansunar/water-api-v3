import { Module } from '@nestjs/common';
import { WhatsAppBillingService } from './services/whatsapp-billing.service';
import { AdminWhatsAppRateService } from './services/admin-whatsapp-rate.service';
import { SellerWhatsAppController } from './controllers/seller-whatsapp.controller';
import { AdminWhatsAppRateController } from './controllers/admin-whatsapp-rate.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [PrismaModule, WalletModule],
  controllers: [SellerWhatsAppController, AdminWhatsAppRateController],
  providers: [WhatsAppBillingService, AdminWhatsAppRateService],
  exports: [WhatsAppBillingService],
})
export class WhatsAppBillingModule {}
