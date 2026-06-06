import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { WhatsAppBillingModule } from '../whatsapp-billing/whatsapp-billing.module';
import { WhatsAppService } from './services/whatsapp.service';
import { WhatsAppNotificationService } from './services/whatsapp-notification.service';
import { WhatsAppController } from './controllers/whatsapp.controller';

/**
 * WhatsApp Module
 * Handles WhatsApp provider integration and business notifications
 *
 * Exports:
 * - WhatsAppService: Provider abstraction for sending messages
 * - WhatsAppNotificationService: Business logic for notifications
 *
 * Dependencies:
 * - WhatsAppBillingModule: Billing and wallet charging
 * - SubscriptionModule: Plan-based feature access
 * - PrismaModule: Database access
 */
@Module({
  imports: [PrismaModule, WhatsAppBillingModule, SubscriptionModule],
  providers: [WhatsAppService, WhatsAppNotificationService],
  controllers: [WhatsAppController],
  exports: [WhatsAppService, WhatsAppNotificationService],
})
export class WhatsAppModule {}
