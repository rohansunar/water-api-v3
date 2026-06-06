import { WhatsAppMessageKind, WhatsAppMessageStatus } from '@prisma/client';

/**
 * Result of message log creation
 */
export interface MessageLogResult {
  id: string;
  sellerId: string;
  kind: WhatsAppMessageKind;
  status: WhatsAppMessageStatus;
  recipient: string;
  createdAt: Date;
}

/**
 * Result of marking message sent and charging
 */
export interface ChargeResult {
  messageLogId: string;
  status: WhatsAppMessageStatus;
  chargedAmount: string | number;
  walletBalanceAfter: string | number | null;
  isPaid: boolean;
}

/**
 * Balance status with warnings
 */
export interface BalanceStatus {
  balance: string | number;
  estimatedMessages: number;
  warnings: string[];
  avgCostPerMessage: string | number;
}

/**
 * Cost breakdown by message kind
 */
export interface CostBreakdown {
  kind: WhatsAppMessageKind;
  cost: string | number;
  count: number;
}

/**
 * Cost summary response
 */
export interface CostSummary {
  totalCost: string | number;
  totalMessages: number;
  breakdown: CostBreakdown[];
}
