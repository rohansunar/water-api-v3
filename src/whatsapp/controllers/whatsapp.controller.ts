import { Controller, Get, Param, Post, Req } from '@nestjs/common';
import { WhatsAppNotificationService } from '../services/whatsapp-notification.service';

/**
 * WhatsApp Controller (Seller-facing endpoints)
 * Handles manual WhatsApp notification triggers
 *
 * Authentication note:
 * The parent WhatsAppModule imports AuthModule and applies JwtAuthGuard
 * via NestJS global guards configured in AuthModule. This controller
 * relies on that global guard rather than redeclaring it here to keep
 * per-controller boilerplate minimal and consistent with other modules.
 */
@Controller('seller/whatsapp')
export class WhatsAppController {
  constructor(
    private readonly notificationService: WhatsAppNotificationService,
  ) {}

  /**
   * Check if seller has WhatsApp feature access
   * GET /seller/whatsapp/feature-access
   */
  @Get('feature-access')
  async checkFeatureAccess(@Req() req: any) {
    const sellerId = req.user.sellerId;
    return this.notificationService.checkFeatureAccess(sellerId);
  }

  /**
   * Send delivery WhatsApp notification manually
   * POST /seller/whatsapp/deliveries/:deliveryId/send
   */
  @Post('deliveries/:deliveryId/send')
  async sendDeliveryNotification(
    @Req() req: any,
    @Param('deliveryId') deliveryId: string,
  ) {
    const sellerId = req.user.sellerId;
    return this.notificationService.sendDeliveryNotification(
      sellerId,
      deliveryId,
    );
  }

  /**
   * Send invoice WhatsApp notification manually
   * POST /seller/whatsapp/invoices/:invoiceId/send
   */
  @Post('invoices/:invoiceId/send')
  async sendInvoiceNotification(
    @Req() req: any,
    @Param('invoiceId') invoiceId: string,
  ) {
    const sellerId = req.user.sellerId;
    return this.notificationService.sendInvoiceNotification(
      sellerId,
      invoiceId,
    );
  }

  /**
   * Send sale WhatsApp notification manually
   * POST /seller/whatsapp/sales/:saleId/send
   */
  @Post('sales/:saleId/send')
  async sendSaleNotification(@Req() req: any, @Param('saleId') saleId: string) {
    const sellerId = req.user.sellerId;
    return this.notificationService.sendSaleNotification(sellerId, saleId);
  }

  /**
   * Send payment receipt WhatsApp notification manually
   * POST /seller/whatsapp/payments/:paymentId/send
   */
  @Post('payments/:paymentId/send')
  async sendPaymentReceiptNotification(
    @Req() req: any,
    @Param('paymentId') paymentId: string,
  ) {
    const sellerId = req.user.sellerId;
    return this.notificationService.sendPaymentReceiptNotification(
      sellerId,
      paymentId,
    );
  }
}
