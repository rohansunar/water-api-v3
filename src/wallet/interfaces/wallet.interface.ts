import { Prisma, WalletTransactionType } from '@prisma/client';

/**
 * Result of a wallet deduction operation
 */
export interface DeductionResult {
  success: boolean;
  balanceAfter?: Prisma.Decimal;
  transactionId?: string;
  currentBalance?: Prisma.Decimal;
  required?: Prisma.Decimal;
}

/**
 * Context for wallet transaction operations
 */
export interface TransactionContext {
  sellerSubscriptionId?: string;
  whatsAppMessageLogId?: string;
  reference?: string;
  note?: string;
}

/**
 * Result of a successful wallet operation
 */
export interface WalletOperationResult {
  newBalance: Prisma.Decimal;
  transactionId: string;
}

/**
 * Filters for transaction history query
 */
export interface TransactionFilters {
  type?: WalletTransactionType;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}
