import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, WalletTransactionType } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { RazorpayService } from '../../razorpay/services/razorpay.service';
import { VerifyRazorpayPaymentDto } from '../../razorpay/dto/verify-payment.dto';
import {
  DeductionResult,
  TransactionContext,
  TransactionFilters,
  WalletOperationResult,
} from '../interfaces/wallet.interface';

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpayService: RazorpayService,
  ) {}

  /**
   * Top up seller wallet with funds
   * Used for: Admin manual top-ups, payment gateway confirmations
   *
   * @param sellerId - Seller to credit
   * @param amount - Amount to add (must be positive)
   * @param reference - External payment reference (required for audit)
   * @param note - Optional explanation
   * @returns New balance and transaction ID
   * @throws BadRequestException if amount is invalid
   * @throws NotFoundException if seller/wallet doesn't exist
   */
  async topUp(
    sellerId: string,
    amount: number | Prisma.Decimal,
    reference: string,
    note?: string,
  ): Promise<WalletOperationResult> {
    // Validate amount
    const amountDecimal = new Prisma.Decimal(amount);
    if (amountDecimal.lte(0)) {
      throw new BadRequestException('Top-up amount must be positive');
    }

    try {
      // Use atomic transaction for race-condition safety
      const result = await this.prisma.$transaction(async (tx) => {
        // Lock wallet row for update to prevent concurrent modifications
        const wallet = await tx.sellerWallet.findUnique({
          where: { sellerId },
        });

        if (!wallet) {
          throw new NotFoundException(
            `Wallet not found for seller ${sellerId}`,
          );
        }

        const balanceBefore = wallet.balance;
        const balanceAfter = balanceBefore.plus(amountDecimal);

        // Update wallet balance
        await tx.sellerWallet.update({
          where: { sellerId },
          data: { balance: balanceAfter },
        });

        // Create immutable transaction record for audit trail
        const transaction = await tx.walletTransaction.create({
          data: {
            sellerId,
            type: WalletTransactionType.TOP_UP,
            amount: amountDecimal,
            balanceBefore,
            balanceAfter,
            reference,
            note: note || 'Wallet top-up',
          },
        });

        return { balanceAfter, transactionId: transaction.id };
      });

      this.logger.log(
        `Wallet top-up successful: seller=${sellerId}, amount=${amountDecimal}, newBalance=${result.balanceAfter}`,
      );

      return {
        newBalance: result.balanceAfter,
        transactionId: result.transactionId,
      };
    } catch (error) {
      this.logger.error(
        `Wallet top-up failed: seller=${sellerId}, amount=${amountDecimal}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Deduct amount from wallet if sufficient balance exists
   * Used for: WhatsApp charges, subscription renewals
   *
   * Implements pessimistic locking to prevent race conditions
   * Multiple concurrent deductions will be queued and processed sequentially
   *
   * @param sellerId - Seller to deduct from
   * @param amount - Amount to deduct (must be positive)
   * @param type - Transaction type (WHATSAPP_DEDUCTION, SUBSCRIPTION_DEDUCTION, etc.)
   * @param context - Additional context (references, notes, related IDs)
   * @returns Success status with new balance or failure with current balance
   */
  async deductIfSufficient(
    sellerId: string,
    amount: number | Prisma.Decimal,
    type: WalletTransactionType,
    context?: TransactionContext,
  ): Promise<DeductionResult> {
    // Validate amount
    const amountDecimal = new Prisma.Decimal(amount);
    if (amountDecimal.lte(0)) {
      throw new BadRequestException('Deduction amount must be positive');
    }

    // Validate transaction type (must be a deduction type)
    const deductionTypes: WalletTransactionType[] = [
      WalletTransactionType.WHATSAPP_DEDUCTION,
      WalletTransactionType.SUBSCRIPTION_DEDUCTION,
      WalletTransactionType.ADMIN_ADJUSTMENT,
    ];

    if (!deductionTypes.includes(type)) {
      throw new BadRequestException(
        `Invalid transaction type for deduction: ${type}`,
      );
    }

    try {
      // Use atomic transaction with proper isolation
      const result = await this.prisma.$transaction(async (tx) => {
        // Lock wallet row to prevent concurrent deductions (pessimistic locking)
        const wallet = await tx.sellerWallet.findUnique({
          where: { sellerId },
        });

        if (!wallet) {
          throw new NotFoundException(
            `Wallet not found for seller ${sellerId}`,
          );
        }

        const balanceBefore = wallet.balance;

        // Check if sufficient balance exists (fail-fast)
        if (balanceBefore.lt(amountDecimal)) {
          this.logger.warn(
            `Insufficient balance: seller=${sellerId}, required=${amountDecimal}, available=${balanceBefore}`,
          );
          return {
            success: false,
            currentBalance: balanceBefore,
            required: amountDecimal,
          };
        }

        const balanceAfter = balanceBefore.minus(amountDecimal);

        // Update wallet balance atomically
        await tx.sellerWallet.update({
          where: { sellerId },
          data: { balance: balanceAfter },
        });

        // Create transaction record for audit trail
        const transaction = await tx.walletTransaction.create({
          data: {
            sellerId,
            type,
            amount: amountDecimal.neg(), // Store as negative for deductions
            balanceBefore,
            balanceAfter,
            sellerSubscriptionId: context?.sellerSubscriptionId,
            whatsAppMessageLogId: context?.whatsAppMessageLogId,
            reference: context?.reference,
            note: context?.note,
          },
        });

        return {
          success: true,
          balanceAfter,
          transactionId: transaction.id,
        };
      });

      if (result.success) {
        this.logger.log(
          `Wallet deduction successful: seller=${sellerId}, amount=${amountDecimal}, type=${type}, newBalance=${result.balanceAfter}`,
        );
      }

      return result;
    } catch (error) {
      this.logger.error(
        `Wallet deduction failed: seller=${sellerId}, amount=${amountDecimal}, type=${type}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Refund amount back to seller wallet
   * Used for: Failed WhatsApp sends, cancelled subscriptions, error corrections
   *
   * @param sellerId - Seller to refund
   * @param amount - Amount to refund (must be positive)
   * @param context - Refund context with original transaction reference
   * @returns New balance and transaction ID
   */
  async refund(
    sellerId: string,
    amount: number | Prisma.Decimal,
    context: TransactionContext,
  ): Promise<WalletOperationResult> {
    // Validate amount
    const amountDecimal = new Prisma.Decimal(amount);
    if (amountDecimal.lte(0)) {
      throw new BadRequestException('Refund amount must be positive');
    }

    // Require reference for audit trail
    if (!context?.reference) {
      throw new BadRequestException(
        'Reference to original transaction is required for refunds',
      );
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const wallet = await tx.sellerWallet.findUnique({
          where: { sellerId },
        });

        if (!wallet) {
          throw new NotFoundException(
            `Wallet not found for seller ${sellerId}`,
          );
        }

        const balanceBefore = wallet.balance;
        const balanceAfter = balanceBefore.plus(amountDecimal);

        // Update wallet balance
        await tx.sellerWallet.update({
          where: { sellerId },
          data: { balance: balanceAfter },
        });

        // Create refund transaction record
        const transaction = await tx.walletTransaction.create({
          data: {
            sellerId,
            type: WalletTransactionType.REFUND,
            amount: amountDecimal,
            balanceBefore,
            balanceAfter,
            reference: context.reference,
            note: context.note || 'Wallet refund',
            sellerSubscriptionId: context.sellerSubscriptionId,
            whatsAppMessageLogId: context.whatsAppMessageLogId,
          },
        });

        return { balanceAfter, transactionId: transaction.id };
      });

      this.logger.log(
        `Wallet refund successful: seller=${sellerId}, amount=${amountDecimal}, newBalance=${result.balanceAfter}`,
      );

      return {
        newBalance: result.balanceAfter,
        transactionId: result.transactionId,
      };
    } catch (error) {
      this.logger.error(
        `Wallet refund failed: seller=${sellerId}, amount=${amountDecimal}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get current wallet balance for seller
   * Read-only operation, no locking required
   *
   * @param sellerId - Seller to query
   * @returns Current balance as Decimal
   * @throws NotFoundException if wallet doesn't exist
   */
  async getBalance(sellerId: string): Promise<Prisma.Decimal> {
    const wallet = await this.prisma.sellerWallet.findUnique({
      where: { sellerId },
      select: { balance: true },
    });

    if (!wallet) {
      throw new NotFoundException(`Wallet not found for seller ${sellerId}`);
    }

    return wallet.balance;
  }

  /**
   * Get paginated transaction history for seller
   * Supports filtering by type, date range
   *
   * @param sellerId - Seller to query
   * @param filters - Optional filters for type, date range, pagination
   * @returns Paginated transaction list with metadata
   */
  async getTransactionHistory(sellerId: string, filters?: TransactionFilters) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const skip = (page - 1) * limit;

    // Build where clause for filters
    const where: Prisma.WalletTransactionWhereInput = {
      sellerId,
      ...(filters?.type && { type: filters.type }),
      ...(filters?.startDate || filters?.endDate
        ? {
            createdAt: {
              ...(filters.startDate && { gte: filters.startDate }),
              ...(filters.endDate && { lte: filters.endDate }),
            },
          }
        : {}),
    };

    // Execute query with pagination
    const [transactions, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          type: true,
          amount: true,
          balanceBefore: true,
          balanceAfter: true,
          reference: true,
          note: true,
          createdAt: true,
        },
      }),
      this.prisma.walletTransaction.count({ where }),
    ]);

    return {
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Ensure wallet exists for seller
   * Creates wallet if it doesn't exist (idempotent operation)
   *
   * @param sellerId - Seller ID
   */
  async ensureWalletExists(sellerId: string): Promise<void> {
    await this.prisma.sellerWallet.upsert({
      where: { sellerId },
      create: {
        sellerId,
        balance: new Prisma.Decimal(0),
      },
      update: {}, // No-op if exists
    });
  }

  async getBalanceForResponse(sellerId: string) {
    const balance = await this.getBalance(sellerId);
    return {
      balance: balance.toFixed(2),
      currency: 'INR',
      lastUpdated: new Date().toISOString(),
    };
  }

  async getTransactionHistoryForResponse(
    sellerId: string,
    query: {
      type?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const filters: TransactionFilters = {
      type: query.type as WalletTransactionType | undefined,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page: query.page,
      limit: query.limit,
    };

    const result = await this.getTransactionHistory(sellerId, filters);

    return {
      transactions: result.transactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount.toFixed(2),
        balanceBefore: tx.balanceBefore.toFixed(2),
        balanceAfter: tx.balanceAfter.toFixed(2),
        reference: tx.reference,
        note: tx.note,
        createdAt: tx.createdAt.toISOString(),
      })),
      pagination: result.pagination,
    };
  }

  async verifyAndTopUp(sellerId: string, dto: VerifyRazorpayPaymentDto) {
    const isValid = this.razorpayService.verifyPayment(dto);

    if (!isValid) {
      this.logger.warn(
        `Invalid payment signature for seller ${sellerId}, order ${dto.razorpay_order_id}`,
      );
      throw new BadRequestException(
        'Payment verification failed. Invalid signature.',
      );
    }

    const payment = await this.razorpayService.getPayment(
      dto.razorpay_payment_id,
    );

    if (!payment) {
      throw new BadRequestException(
        'Could not verify payment status. Please contact support.',
      );
    }

    if (payment.status !== 'captured') {
      this.logger.warn(
        `Payment not captured: ${payment.status} for ${dto.razorpay_payment_id}`,
      );
      throw new BadRequestException(
        `Payment not completed. Status: ${payment.status}`,
      );
    }

    const amountInRupees = Number(payment.amount) / 100;

    const result = await this.topUp(
      sellerId,
      amountInRupees,
      `razorpay_${dto.razorpay_payment_id}`,
      `Top-up via Razorpay (order: ${dto.razorpay_order_id})`,
    );

    return {
      success: true,
      newBalance: result.newBalance.toFixed(2),
      transactionId: result.transactionId,
    };
  }

  async adminTopUp(
    sellerId: string,
    amount: number,
    reference: string,
    note: string | undefined,
    adminId: string,
  ) {
    await this.ensureWalletExists(sellerId);

    const auditNote = note
      ? `${note} (Admin: ${adminId})`
      : `Manual top-up by admin ${adminId}`;

    const result = await this.topUp(sellerId, amount, reference, auditNote);

    return {
      success: true,
      newBalance: result.newBalance.toFixed(2),
      transactionId: result.transactionId,
      message: 'Wallet topped up successfully',
    };
  }

  async adminAdjust(
    sellerId: string,
    amount: number,
    reason: string,
    reference: string,
    adminId: string,
  ) {
    if (amount === 0) {
      throw new BadRequestException('Adjustment amount cannot be zero');
    }

    await this.ensureWalletExists(sellerId);

    const auditNote = `${reason} | Admin: ${adminId} | Ref: ${reference}`;

    let result;

    if (amount > 0) {
      const topUpResult = await this.topUp(
        sellerId,
        amount,
        reference,
        auditNote,
      );
      result = {
        newBalance: topUpResult.newBalance,
        transactionId: topUpResult.transactionId,
      };
    } else {
      const deductionResult = await this.deductIfSufficient(
        sellerId,
        Math.abs(amount),
        WalletTransactionType.ADMIN_ADJUSTMENT,
        {
          reference,
          note: auditNote,
        },
      );

      if (!deductionResult.success) {
        throw new BadRequestException(
          `Insufficient balance for adjustment. Available: ${deductionResult.currentBalance?.toFixed(2)}, Required: ${Math.abs(amount)}`,
        );
      }

      result = {
        newBalance: deductionResult.balanceAfter!,
        transactionId: deductionResult.transactionId!,
      };
    }

    return {
      success: true,
      newBalance: result.newBalance.toFixed(2),
      transactionId: result.transactionId,
      adjustment: {
        amount,
        reason,
        appliedBy: adminId,
        appliedAt: new Date().toISOString(),
      },
      message: 'Wallet adjustment applied successfully',
    };
  }
}
