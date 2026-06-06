import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  WhatsAppMessageKind,
  WhatsAppMessageStatus,
  WalletTransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { WalletService } from '../../wallet/services/wallet.service';

/**
 * WhatsApp Billing Service
 * Handles post-send WhatsApp billing with wallet integration
 *
 * Billing Model: Charge AFTER successful delivery, not before
 * Benefits:
 * - Better UX: Only pay for what actually gets sent
 * - No refunds needed for failed sends
 * - Debt tracking for insufficient balance scenarios
 *
 * Flow:
 * 1. createMessageLog() - Creates PENDING log
 * 2. markSentAndCharge() - Updates to SENT, charges wallet
 * 3. markFailed() - Updates to FAILED, no charge
 * 4. processDeliveryReport() - Handles async delivery confirmations
 */
@Injectable()
export class WhatsAppBillingService {
  private readonly logger = new Logger(WhatsAppBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
  ) {}

  /**
   * Create a pending WhatsApp message log before sending
   * This is step 1 in the post-send billing flow
   *
   * @param sellerId - Seller sending the message
   * @param kind - Message type (DELIVERY, INVOICE, etc.)
   * @param recipient - Phone number receiving message
   * @param idempotencyKey - Unique key to prevent duplicate sends
   * @param relatedEntityId - Optional related delivery/sale/invoice ID
   * @returns Created message log
   */
  async createMessageLog(
    sellerId: string,
    kind: WhatsAppMessageKind,
    recipient: string,
    idempotencyKey?: string,
    relatedEntityId?: {
      deliveryId?: string;
      saleId?: string;
      invoiceId?: string;
    },
  ) {
    try {
      // Check if idempotency key already exists (prevent duplicate sends)
      if (idempotencyKey) {
        const existing = await this.prisma.whatsAppMessageLog.findUnique({
          where: { idempotencyKey },
        });

        if (existing) {
          // Allow re-send if previous attempt failed (reuse the log entry)
          if (existing.status === WhatsAppMessageStatus.FAILED) {
            this.logger.log(
              `Re-sending previously failed message: idempotencyKey=${idempotencyKey}`,
            );
            await this.prisma.whatsAppMessageLog.update({
              where: { id: existing.id },
              data: {
                status: WhatsAppMessageStatus.PENDING,
                errorMessage: null,
                providerMessageId: null,
                sentAt: null,
              },
            });
            return existing;
          }

          this.logger.warn(
            `Duplicate send attempt blocked: idempotencyKey=${idempotencyKey}`,
          );
          throw new BadRequestException(
            'Message already sent with this idempotency key',
          );
        }
      }

      // Create PENDING log entry
      const messageLog = await this.prisma.whatsAppMessageLog.create({
        data: {
          sellerId,
          kind,
          status: WhatsAppMessageStatus.PENDING,
          recipient,
          idempotencyKey,
          relatedDeliveryId: relatedEntityId?.deliveryId,
          relatedSaleId: relatedEntityId?.saleId,
          relatedInvoiceId: relatedEntityId?.invoiceId,
        },
      });

      this.logger.log(
        `Message log created: id=${messageLog.id}, seller=${sellerId}, kind=${kind}, recipient=${recipient}`,
      );

      return messageLog;
    } catch (error) {
      this.logger.error(
        `Failed to create message log: seller=${sellerId}, kind=${kind}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Mark message as sent and charge wallet
   * This is step 2 - called after provider confirms successful send
   *
   * Post-send billing approach:
   * - If wallet has sufficient balance: Charge and mark CHARGED
   * - If wallet has insufficient balance: Mark SENT_BUT_UNPAID (debt tracking)
   *
   * @param messageLogId - Message log to update
   * @param providerMessageId - Provider's message ID for tracking
   * @returns Updated message log with charge status
   */
  async markSentAndCharge(messageLogId: string, providerMessageId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Get message log with seller info
        const messageLog = await tx.whatsAppMessageLog.findUnique({
          where: { id: messageLogId },
          include: { seller: true },
        });

        if (!messageLog) {
          throw new NotFoundException(`Message log not found: ${messageLogId}`);
        }

        // Get current active rate for this message kind
        const rate = await this.getActiveRateForKind(messageLog.kind, tx);
        const chargeAmount = rate.pricePerMsg;

        // Get current wallet balance
        const walletBalance = await this.walletService.getBalance(
          messageLog.sellerId,
        );

        // Attempt to deduct from wallet
        const deductionResult = await this.walletService.deductIfSufficient(
          messageLog.sellerId,
          chargeAmount,
          WalletTransactionType.WHATSAPP_DEDUCTION,
          {
            whatsAppMessageLogId: messageLogId,
            reference: providerMessageId,
            note: `WhatsApp ${messageLog.kind} message to ${messageLog.recipient}`,
          },
        );

        // Determine final status based on deduction result
        const finalStatus = deductionResult.success
          ? WhatsAppMessageStatus.CHARGED
          : WhatsAppMessageStatus.SENT_BUT_UNPAID;

        // Update message log with send details and charge status
        const updatedLog = await tx.whatsAppMessageLog.update({
          where: { id: messageLogId },
          data: {
            status: finalStatus,
            providerMessageId,
            chargedAmount: chargeAmount,
            walletBalanceBefore: walletBalance,
            walletBalanceAfter: deductionResult.success
              ? deductionResult.balanceAfter
              : walletBalance,
            walletTransactionId: deductionResult.success
              ? deductionResult.transactionId
              : null,
            sentAt: new Date(),
          },
        });

        if (deductionResult.success) {
          this.logger.log(
            `Message sent and charged: id=${messageLogId}, amount=${chargeAmount}, newBalance=${deductionResult.balanceAfter}`,
          );
        } else {
          this.logger.warn(
            `Message sent but unpaid (insufficient balance): id=${messageLogId}, required=${chargeAmount}, available=${walletBalance}`,
          );
        }

        return updatedLog;
      });
    } catch (error) {
      this.logger.error(
        `Failed to mark sent and charge: messageLogId=${messageLogId}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Mark message as failed (no charge)
   * Called when provider rejects message or send fails
   *
   * @param messageLogId - Message log to update
   * @param errorMessage - Error details from provider
   */
  async markFailed(messageLogId: string, errorMessage: string) {
    try {
      const updatedLog = await this.prisma.whatsAppMessageLog.update({
        where: { id: messageLogId },
        data: {
          status: WhatsAppMessageStatus.FAILED,
          errorMessage,
        },
      });

      this.logger.log(
        `Message marked as failed (no charge): id=${messageLogId}, error=${errorMessage}`,
      );

      return updatedLog;
    } catch (error) {
      this.logger.error(
        `Failed to mark message as failed: messageLogId=${messageLogId}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Process delivery report from WhatsApp provider
   * Handles async delivery confirmations and late failures
   *
   * @param providerMessageId - Provider's message ID
   * @param deliveryStatus - Delivery status from provider ('delivered', 'failed', etc.)
   */
  async processDeliveryReport(
    providerMessageId: string,
    deliveryStatus: string,
  ) {
    try {
      // Find message log by provider ID
      const messageLog = await this.prisma.whatsAppMessageLog.findFirst({
        where: { providerMessageId },
      });

      if (!messageLog) {
        this.logger.warn(
          `Delivery report received for unknown message: ${providerMessageId}`,
        );
        return;
      }

      // Handle different delivery statuses
      if (deliveryStatus === 'delivered') {
        // Success: Mark as DELIVERED (charge already happened in markSentAndCharge)
        await this.prisma.whatsAppMessageLog.update({
          where: { id: messageLog.id },
          data: { status: WhatsAppMessageStatus.DELIVERED },
        });

        this.logger.log(
          `Message delivery confirmed: id=${messageLog.id}, provider=${providerMessageId}`,
        );
      } else if (
        deliveryStatus === 'failed' &&
        messageLog.chargedAmount.gt(0)
      ) {
        // Late failure: Refund if we already charged
        if (
          messageLog.status === WhatsAppMessageStatus.CHARGED ||
          messageLog.status === WhatsAppMessageStatus.DELIVERED
        ) {
          await this.walletService.refund(
            messageLog.sellerId,
            messageLog.chargedAmount,
            {
              reference: providerMessageId,
              note: `Refund for failed delivery: ${providerMessageId}`,
              whatsAppMessageLogId: messageLog.id,
            },
          );

          await this.prisma.whatsAppMessageLog.update({
            where: { id: messageLog.id },
            data: { status: WhatsAppMessageStatus.DELIVERED_BUT_FAILED },
          });

          this.logger.log(
            `Message delivery failed, refunded: id=${messageLog.id}, amount=${messageLog.chargedAmount}`,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to process delivery report: provider=${providerMessageId}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Check wallet balance and return warning status
   * Used to warn sellers about low balance before they attempt sends
   *
   * @param sellerId - Seller to check
   * @returns Balance status with warnings
   */
  async checkBalanceAndWarn(sellerId: string) {
    try {
      const balance = await this.walletService.getBalance(sellerId);

      // Get average message cost for estimation
      const rates = await this.prisma.whatsAppRate.findMany({
        where: { isActive: true },
      });

      const avgRate = rates
        .reduce((sum, r) => sum.plus(r.pricePerMsg), new Prisma.Decimal(0))
        .dividedBy(rates.length || 1);

      // Calculate estimated remaining messages
      const estimatedMessages = balance.dividedBy(avgRate).floor().toNumber();

      // Warning thresholds
      const warnings: string[] = [];
      if (balance.lte(0)) {
        warnings.push(
          'Wallet balance is zero. Please top up to send messages.',
        );
      } else if (balance.lt(100)) {
        warnings.push(
          `Low balance: ₹${balance}. Estimated ${estimatedMessages} messages remaining.`,
        );
      }

      return {
        balance,
        estimatedMessages,
        warnings,
        avgCostPerMessage: avgRate,
      };
    } catch (error) {
      this.logger.error(`Failed to check balance: seller=${sellerId}`, error);
      throw error;
    }
  }

  /**
   * Get message logs for seller with filters
   *
   * @param sellerId - Seller to query
   * @param filters - Optional filters (kind, status, date range, pagination)
   */
  async getMessageLogs(
    sellerId: string,
    filters?: {
      kind?: WhatsAppMessageKind;
      status?: WhatsAppMessageStatus;
      startDate?: Date;
      endDate?: Date;
      page?: number;
      limit?: number;
    },
  ) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.WhatsAppMessageLogWhereInput = {
      sellerId,
      ...(filters?.kind && { kind: filters.kind }),
      ...(filters?.status && { status: filters.status }),
      ...(filters?.startDate || filters?.endDate
        ? {
            createdAt: {
              ...(filters.startDate && { gte: filters.startDate }),
              ...(filters.endDate && { lte: filters.endDate }),
            },
          }
        : {}),
    };

    const [logs, total] = await Promise.all([
      this.prisma.whatsAppMessageLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.whatsAppMessageLog.count({ where }),
    ]);

    return {
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get cost summary for seller
   * Shows total costs by message kind and overall spending
   *
   * @param sellerId - Seller to query
   * @param startDate - Optional start date for range
   * @param endDate - Optional end date for range
   */
  async getCostSummary(sellerId: string, startDate?: Date, endDate?: Date) {
    const where: Prisma.WhatsAppMessageLogWhereInput = {
      sellerId,
      status: {
        in: [WhatsAppMessageStatus.CHARGED, WhatsAppMessageStatus.DELIVERED],
      },
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate && { gte: startDate }),
              ...(endDate && { lte: endDate }),
            },
          }
        : {}),
    };

    // Get total cost and message count
    const aggregate = await this.prisma.whatsAppMessageLog.aggregate({
      where,
      _sum: { chargedAmount: true },
      _count: true,
    });

    // Get breakdown by message kind
    const byKind = await this.prisma.whatsAppMessageLog.groupBy({
      by: ['kind'],
      where,
      _sum: { chargedAmount: true },
      _count: true,
    });

    return {
      totalCost: aggregate._sum.chargedAmount || new Prisma.Decimal(0),
      totalMessages: aggregate._count,
      breakdown: byKind.map((item) => ({
        kind: item.kind,
        cost: item._sum.chargedAmount || new Prisma.Decimal(0),
        count: item._count,
      })),
    };
  }

  /**
   * Get active rate for message kind
   * Internal helper to find current pricing
   */
  private async getActiveRateForKind(
    kind: WhatsAppMessageKind,
    tx?: Prisma.TransactionClient,
  ) {
    const prisma = tx || this.prisma;

    const rate = await prisma.whatsAppRate.findFirst({
      where: {
        kind,
        isActive: true,
      },
      orderBy: { effectiveFrom: 'desc' },
    });

    if (!rate) {
      throw new NotFoundException(
        `No active rate found for message kind: ${kind}`,
      );
    }

    return rate;
  }

  /**
   * Get all active rates
   * Used for displaying pricing to sellers
   */
  async getActiveRates() {
    const rates = await this.prisma.whatsAppRate.findMany({
      where: { isActive: true },
      orderBy: [{ kind: 'asc' }, { effectiveFrom: 'desc' }],
    });

    // Group by kind and take only the most recent active rate
    const rateMap = new Map<WhatsAppMessageKind, (typeof rates)[0]>();

    for (const rate of rates) {
      if (!rateMap.has(rate.kind)) {
        rateMap.set(rate.kind, rate);
      }
    }

    return Array.from(rateMap.values());
  }
}
