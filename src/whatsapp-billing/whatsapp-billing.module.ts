import { Module } from '@nestjs/common';
import { WhatsAppBillingService } from './services/whatsapp-billing.service';
import { SellerWhatsAppController } from './controllers/seller-whatsapp.controller';
import { AdminWhatsAppRateController } from './controllers/admin-whatsapp-rate.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletModule } from '../wallet/wallet.module';

/**
 * WhatsApp Billing Module
 * Phase 4: Post-send WhatsApp billing with wallet integration
 *
 * Responsibilities:
 * - Track WhatsApp message logs (PENDING → SENT → CHARGED/SENT_BUT_UNPAID)
 * - Charge wallet after successful message delivery
 * - Handle debt tracking for insufficient balance
 * - Manage WhatsApp message rates
 * - Provide cost summaries and balance warnings
 *
 * Exports:
 * - WhatsAppBillingService for integration with delivery/sale/invoice modules
 */
@Module({
  imports: [PrismaModule, WalletModule],
  controllers: [SellerWhatsAppController, AdminWhatsAppRateController],
  providers: [WhatsAppBillingService],
  exports: [WhatsAppBillingService], // Export for use in other modules
})
export class WhatsAppBillingModule {}
