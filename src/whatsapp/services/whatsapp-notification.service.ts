import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { WhatsAppMessageKind } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { PlanAccessService } from '../../subscription/services/plan-access.service';
import { WhatsAppBillingService } from '../../whatsapp-billing/services/whatsapp-billing.service';
import { WhatsAppService } from './whatsapp.service';
import { MessageTemplates } from '../templates/message-templates';

export interface WhatsAppSendResult {
  success: boolean;
  status: 'SENT' | 'CHARGED' | 'SENT_BUT_UNPAID' | 'FAILED' | 'BLOCKED';
  messageId?: string;
  providerMessageId?: string;
  chargedAmount?: string;
  error?: string;
  upgradeRequired?: boolean;
  warning?: string;
}

/**
 * WhatsApp Notification Service
 * Orchestrates WhatsApp message sending for business events
 *
 * Architecture:
 * - Integrates with WhatsAppService (provider) for actual sending
 * - Integrates with WhatsAppBillingService for charging
 * - Enforces plan-based access control
 * - Handles message templating and formatting
 *
 * Key Principles:
 * - Business operations succeed even if WhatsApp fails
 * - Clear separation between sending and billing
 * - Idempotent operations via unique keys
 * - Plan-based feature access enforcement
 */
@Injectable()
export class WhatsAppNotificationService {
  private readonly logger = new Logger(WhatsAppNotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsappService: WhatsAppService,
    private readonly billingService: WhatsAppBillingService,
    private readonly planAccessService: PlanAccessService,
  ) {}

  /**
   * Check balance and return warning if low
   * Non-blocking: only warns, never blocks sends
   */
  private async getBalanceWarning(
    sellerId: string,
  ): Promise<string | undefined> {
    try {
      const status = await this.billingService.checkBalanceAndWarn(sellerId);
      if (status.warnings.length > 0) {
        return status.warnings[0];
      }
    } catch {
      // Silently ignore balance check failures
    }
    return undefined;
  }

  /**
   * Send delivery notification via WhatsApp
   *
   * Flow:
   * 1. Check plan access (WHATSAPP feature)
   * 2. Load delivery and customer data
   * 3. Format message using template
   * 4. Create billing log (PENDING)
   * 5. Send via provider
   * 6. Mark sent and charge wallet
   *
   * @param sellerId - Seller sending the notification
   * @param deliveryId - Delivery to notify about
   * @returns Send result with status
   */
  async sendDeliveryNotification(
    sellerId: string,
    deliveryId: string,
  ): Promise<WhatsAppSendResult> {
    try {
      // Check if seller has WhatsApp feature access
      const plan = await this.planAccessService.getPlanSnapshot(sellerId);
      if (!plan || !plan.canAccessWhatsApp) {
        return {
          success: false,
          status: 'BLOCKED',
          error: 'WhatsApp notifications require GROWTH or ENTERPRISE plan',
          upgradeRequired: true,
        };
      }

      // Load delivery with customer and seller data
      const delivery = await this.prisma.delivery.findFirst({
        where: { id: deliveryId, sellerId },
        include: {
          customer: { select: { name: true, phone: true } },
          seller: { select: { businessName: true } },
        },
      });

      if (!delivery) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Delivery not found',
        };
      }

      // Check wallet balance for warning (non-blocking)
      const warning = await this.getBalanceWarning(sellerId);

      // Validate customer phone number
      const phone = this.whatsappService.formatPhoneNumber(
        delivery.customer.phone,
      );
      if (!this.whatsappService.validatePhoneNumber(phone)) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Invalid customer phone number',
        };
      }

      // Format message using template
      const message = MessageTemplates.deliveryNotification({
        customerName: delivery.customer.name,
        deliveryDate: MessageTemplates.formatDate(delivery.deliveryDate),
        jarCount: delivery.quantity,
        businessName: delivery.seller.businessName || 'Water Delivery',
      });

      // Generate idempotency key (delivery_id + kind)
      const idempotencyKey = `delivery_${deliveryId}_${WhatsAppMessageKind.DELIVERY}`;

      // Create billing log (PENDING status)
      const messageLog = await this.billingService.createMessageLog(
        sellerId,
        WhatsAppMessageKind.DELIVERY,
        phone,
        idempotencyKey,
        { deliveryId },
      );

      try {
        // Send via provider
        const providerMessageId = await this.whatsappService.sendTextMessage(
          phone,
          message,
          idempotencyKey,
        );

        // Mark sent and charge wallet (post-send billing)
        const updatedLog = await this.billingService.markSentAndCharge(
          messageLog.id,
          providerMessageId,
        );

        // Persist WhatsApp status on delivery record
        await this.prisma.delivery.update({
          where: { id: deliveryId },
          data: {
            whatsappSentAt: new Date(),
            whatsappMessageId: providerMessageId,
          },
        });

        return {
          success: true,
          status:
            updatedLog.status === 'CHARGED' ? 'CHARGED' : 'SENT_BUT_UNPAID',
          messageId: messageLog.id,
          providerMessageId,
          chargedAmount: updatedLog.chargedAmount.toString(),
          ...(warning && { warning }),
        };
      } catch (sendError) {
        // Send failed: Mark as failed, no charge
        await this.billingService.markFailed(
          messageLog.id,
          (sendError as Error).message,
        );

        return {
          success: false,
          status: 'FAILED',
          messageId: messageLog.id,
          error: (sendError as Error).message,
        };
      }
    } catch (error) {
      this.logger.error(
        `Failed to send delivery notification: deliveryId=${deliveryId}`,
        (error as Error).stack,
      );
      return {
        success: false,
        status: 'FAILED',
        error: (error as Error).message,
      };
    }
  }

  /**
   * Send invoice notification via WhatsApp
   *
   * @param sellerId - Seller sending the notification
   * @param invoiceId - Invoice to notify about
   * @returns Send result with status
   */
  async sendInvoiceNotification(
    sellerId: string,
    invoiceId: string,
  ): Promise<WhatsAppSendResult> {
    try {
      // Check plan access
      const plan = await this.planAccessService.getPlanSnapshot(sellerId);
      if (!plan || !plan.canAccessWhatsApp) {
        return {
          success: false,
          status: 'BLOCKED',
          error: 'WhatsApp notifications require GROWTH or ENTERPRISE plan',
          upgradeRequired: true,
        };
      }

      // Load invoice with customer and seller data
      const invoice = await this.prisma.invoice.findFirst({
        where: { id: invoiceId, sellerId },
        include: {
          customer: { select: { name: true, phone: true } },
          seller: { select: { businessName: true } },
        },
      });

      if (!invoice) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Invoice not found',
        };
      }

      // Check wallet balance for warning (non-blocking)
      const warning = await this.getBalanceWarning(sellerId);

      // Validate customer phone number
      const phone = this.whatsappService.formatPhoneNumber(
        invoice.customer.phone,
      );
      if (!this.whatsappService.validatePhoneNumber(phone)) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Invalid customer phone number',
        };
      }

      // Format message using template
      const dueDate = new Date(invoice.periodTo);
      dueDate.setDate(dueDate.getDate() + 10); // 10 days after period end

      const message = MessageTemplates.invoiceNotification({
        customerName: invoice.customer.name,
        month: MessageTemplates.formatMonth(invoice.month),
        amount: MessageTemplates.formatAmount(invoice.totalAmount.toString()),
        dueDate: MessageTemplates.formatDate(dueDate),
        invoiceLink: invoice.invoicePdfPath || undefined,
        businessName: invoice.seller.businessName || 'Water Delivery',
      });

      // Generate idempotency key (invoice_id + month + kind)
      const idempotencyKey = `invoice_${invoiceId}_${invoice.month}_${WhatsAppMessageKind.INVOICE}`;

      // Create billing log
      const messageLog = await this.billingService.createMessageLog(
        sellerId,
        WhatsAppMessageKind.INVOICE,
        phone,
        idempotencyKey,
        { invoiceId },
      );

      try {
        // Send via provider
        const providerMessageId = await this.whatsappService.sendTextMessage(
          phone,
          message,
          idempotencyKey,
        );

        // Mark sent and charge wallet
        const updatedLog = await this.billingService.markSentAndCharge(
          messageLog.id,
          providerMessageId,
        );

        // Update invoice whatsappSentAt timestamp
        await this.prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            whatsappSentAt: new Date(),
            whatsappMessageId: providerMessageId,
          },
        });

        return {
          success: true,
          status:
            updatedLog.status === 'CHARGED' ? 'CHARGED' : 'SENT_BUT_UNPAID',
          messageId: messageLog.id,
          providerMessageId,
          chargedAmount: updatedLog.chargedAmount.toString(),
          ...(warning && { warning }),
        };
      } catch (sendError) {
        // Send failed: Mark as failed, no charge
        await this.billingService.markFailed(
          messageLog.id,
          (sendError as Error).message,
        );

        return {
          success: false,
          status: 'FAILED',
          messageId: messageLog.id,
          error: (sendError as Error).message,
        };
      }
    } catch (error) {
      this.logger.error(
        `Failed to send invoice notification: invoiceId=${invoiceId}`,
        (error as Error).stack,
      );
      return {
        success: false,
        status: 'FAILED',
        error: (error as Error).message,
      };
    }
  }

  /**
   * Send sale/product order notification via WhatsApp
   *
   * @param sellerId - Seller sending the notification
   * @param saleId - Sale to notify about
   * @returns Send result with status
   */
  async sendSaleNotification(
    sellerId: string,
    saleId: string,
  ): Promise<WhatsAppSendResult> {
    try {
      // Check plan access
      const plan = await this.planAccessService.getPlanSnapshot(sellerId);
      if (!plan || !plan.canAccessWhatsApp) {
        return {
          success: false,
          status: 'BLOCKED',
          error: 'WhatsApp notifications require GROWTH or ENTERPRISE plan',
          upgradeRequired: true,
        };
      }

      // Load sale with customer, product, and seller data
      const sale = await this.prisma.sale.findFirst({
        where: { id: saleId, sellerId },
        include: {
          customer: { select: { name: true, phone: true } },
          product: { select: { name: true } },
          seller: { select: { businessName: true } },
        },
      });

      if (!sale) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Sale not found',
        };
      }

      // Check wallet balance for warning (non-blocking)
      const warning = await this.getBalanceWarning(sellerId);

      // Validate customer phone number
      const phone = this.whatsappService.formatPhoneNumber(sale.customer.phone);
      if (!this.whatsappService.validatePhoneNumber(phone)) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Invalid customer phone number',
        };
      }

      // Format message using template
      const message = MessageTemplates.saleNotification({
        customerName: sale.customer.name,
        productName: sale.product.name,
        quantity: sale.quantity,
        amount: MessageTemplates.formatAmount(sale.totalAmount.toString()),
        businessName: sale.seller.businessName || 'Water Delivery',
      });

      // Generate idempotency key (sale_id + kind)
      const idempotencyKey = `sale_${saleId}_${WhatsAppMessageKind.SALE}`;

      // Create billing log
      const messageLog = await this.billingService.createMessageLog(
        sellerId,
        WhatsAppMessageKind.SALE,
        phone,
        idempotencyKey,
        { saleId },
      );

      try {
        // Send via provider
        const providerMessageId = await this.whatsappService.sendTextMessage(
          phone,
          message,
          idempotencyKey,
        );

        // Mark sent and charge wallet
        const updatedLog = await this.billingService.markSentAndCharge(
          messageLog.id,
          providerMessageId,
        );

        // Persist WhatsApp status on sale record
        await this.prisma.sale.update({
          where: { id: saleId },
          data: {
            whatsappSentAt: new Date(),
            whatsappMessageId: providerMessageId,
          },
        });

        return {
          success: true,
          status:
            updatedLog.status === 'CHARGED' ? 'CHARGED' : 'SENT_BUT_UNPAID',
          messageId: messageLog.id,
          providerMessageId,
          chargedAmount: updatedLog.chargedAmount.toString(),
          ...(warning && { warning }),
        };
      } catch (sendError) {
        // Send failed: Mark as failed, no charge
        await this.billingService.markFailed(
          messageLog.id,
          (sendError as Error).message,
        );

        return {
          success: false,
          status: 'FAILED',
          messageId: messageLog.id,
          error: (sendError as Error).message,
        };
      }
    } catch (error) {
      this.logger.error(
        `Failed to send sale notification: saleId=${saleId}`,
        (error as Error).stack,
      );
      return {
        success: false,
        status: 'FAILED',
        error: (error as Error).message,
      };
    }
  }

  /**
   * Send payment receipt notification via WhatsApp
   *
   * @param sellerId - Seller sending the notification
   * @param paymentId - Payment to send receipt for
   * @returns Send result with status
   */
  async sendPaymentReceiptNotification(
    sellerId: string,
    paymentId: string,
  ): Promise<WhatsAppSendResult> {
    try {
      const plan = await this.planAccessService.getPlanSnapshot(sellerId);
      if (!plan || !plan.canAccessWhatsApp) {
        return {
          success: false,
          status: 'BLOCKED',
          error: 'WhatsApp notifications require GROWTH or ENTERPRISE plan',
          upgradeRequired: true,
        };
      }

      const payment = await this.prisma.payment.findFirst({
        where: { id: paymentId, sellerId },
        include: {
          customer: { select: { name: true, phone: true } },
          seller: { select: { businessName: true } },
        },
      });

      if (!payment) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Payment not found',
        };
      }

      // Check wallet balance for warning (non-blocking)
      const warning = await this.getBalanceWarning(sellerId);

      const phone = this.whatsappService.formatPhoneNumber(
        payment.customer.phone,
      );
      if (!this.whatsappService.validatePhoneNumber(phone)) {
        return {
          success: false,
          status: 'FAILED',
          error: 'Invalid customer phone number',
        };
      }

      const message = MessageTemplates.paymentReceipt({
        customerName: payment.customer.name,
        amount: MessageTemplates.formatAmount(payment.amount.toString()),
        receiptNumber: payment.id.slice(0, 8).toUpperCase(),
        businessName: payment.seller.businessName || 'Water Delivery',
      });

      // Manual re-sends allowed: include epoch so idempotency key is unique per attempt
      const idempotencyKey = `payment_${paymentId}_${WhatsAppMessageKind.OTHER}_${Date.now()}`;

      const messageLog = await this.billingService.createMessageLog(
        sellerId,
        WhatsAppMessageKind.OTHER,
        phone,
        idempotencyKey,
        {},
      );

      try {
        const providerMessageId = await this.whatsappService.sendTextMessage(
          phone,
          message,
          idempotencyKey,
        );

        const updatedLog = await this.billingService.markSentAndCharge(
          messageLog.id,
          providerMessageId,
        );

        return {
          success: true,
          status:
            updatedLog.status === 'CHARGED' ? 'CHARGED' : 'SENT_BUT_UNPAID',
          messageId: messageLog.id,
          providerMessageId,
          chargedAmount: updatedLog.chargedAmount.toString(),
          ...(warning && { warning }),
        };
      } catch (sendError) {
        await this.billingService.markFailed(
          messageLog.id,
          (sendError as Error).message,
        );

        return {
          success: false,
          status: 'FAILED',
          messageId: messageLog.id,
          error: (sendError as Error).message,
        };
      }
    } catch (error) {
      this.logger.error(
        `Failed to send payment receipt notification: paymentId=${paymentId}`,
        (error as Error).stack,
      );
      return {
        success: false,
        status: 'FAILED',
        error: (error as Error).message,
      };
    }
  }

  /**
   * Check WhatsApp feature access for seller
   * Used for UI feature gating
   *
   * @param sellerId - Seller to check
   * @returns Feature access status
   */
  async checkFeatureAccess(sellerId: string) {
    const plan = await this.planAccessService.getPlanSnapshot(sellerId);

    if (!plan) {
      return {
        hasAccess: false,
        currentPlan: 'NONE',
        message: 'No active subscription',
      };
    }

    if (!plan.canAccessWhatsApp) {
      return {
        hasAccess: false,
        currentPlan: plan.name,
        message: `Your ${plan.name} plan does not include WhatsApp notifications. Upgrade to a plan that supports WhatsApp.`,
      };
    }

    return {
      hasAccess: true,
      currentPlan: plan.name,
    };
  }
}
