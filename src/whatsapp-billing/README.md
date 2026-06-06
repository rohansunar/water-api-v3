# WhatsApp Billing Module

Phase 4 implementation of post-send WhatsApp billing system with wallet integration.

## Overview

This module implements a **post-send billing model** for WhatsApp messages, where sellers are charged **after** successful message delivery rather than before. This approach provides better UX and eliminates the need for refunds when messages fail.

## Key Features

- ✅ **Post-Send Charging**: Charge wallet only after provider confirms successful send
- ✅ **Debt Tracking**: Track unpaid messages when wallet has insufficient balance
- ✅ **Idempotency**: Prevent duplicate charges with unique idempotency keys
- ✅ **Rate Management**: Configurable per-message pricing by message type
- ✅ **Delivery Reports**: Handle async delivery confirmations and late failures
- ✅ **Cost Analytics**: Detailed cost summaries and breakdowns by message kind

## Architecture

### Billing Flow

```
1. CREATE LOG (PENDING)
   └─> createMessageLog()
       └─> Creates WhatsAppMessageLog with status PENDING

2. SEND MESSAGE (SENT + CHARGE)
   └─> markSentAndCharge()
       ├─> Provider confirms send
       ├─> Get active rate for message kind
       ├─> Attempt wallet deduction
       ├─> IF sufficient balance:
       │   └─> Status: CHARGED, create wallet transaction
       └─> IF insufficient balance:
           └─> Status: SENT_BUT_UNPAID (debt tracking)

3. HANDLE FAILURE (FAILED)
   └─> markFailed()
       └─> Status: FAILED, no charge

4. DELIVERY REPORT (DELIVERED / DELIVERED_BUT_FAILED)
   └─> processDeliveryReport()
       ├─> IF delivered: Status: DELIVERED
       └─> IF failed after charge:
           └─> Refund to wallet, Status: DELIVERED_BUT_FAILED
```

### Message Statuses

| Status | Description | Wallet Impact |
|--------|-------------|---------------|
| `PENDING` | Log created, not yet sent | None |
| `SENT` | Provider accepted message | None (intermediate) |
| `CHARGED` | Wallet successfully deducted | Deducted |
| `SENT_BUT_UNPAID` | Sent but insufficient balance (debt) | None (tracked as debt) |
| `FAILED` | Send failed, no charge | None |
| `DELIVERED` | Final delivery confirmed | Already charged |
| `DELIVERED_BUT_FAILED` | Late failure, refunded | Refunded |

### Message Kinds

- `DELIVERY` - Delivery confirmation messages
- `SALE` - Product sale notifications
- `INVOICE` - Invoice and payment reminders
- `OTP` - One-time password messages
- `NOTIFICATION` - General notifications
- `OTHER` - Miscellaneous messages

## Database Schema

### WhatsAppRate

Stores per-message pricing by kind.

```prisma
model WhatsAppRate {
  id            String              @id @default(uuid())
  kind          WhatsAppMessageKind
  pricePerMsg   Decimal             @db.Decimal(10, 2)
  isActive      Boolean             @default(true)
  effectiveFrom DateTime            @default(now())
  createdAt     DateTime            @default(now())
}
```

### WhatsAppMessageLog

Tracks all WhatsApp message sends and charges.

```prisma
model WhatsAppMessageLog {
  id                  String                @id @default(uuid())
  sellerId            String
  kind                WhatsAppMessageKind
  status              WhatsAppMessageStatus
  recipient           String
  providerMessageId   String?
  idempotencyKey      String?               @unique
  chargedAmount       Decimal               @default(0.00)
  walletBalanceBefore Decimal?
  walletBalanceAfter  Decimal?
  walletTransactionId String?
  relatedDeliveryId   String?
  relatedSaleId       String?
  relatedInvoiceId    String?
  errorMessage        String?
  createdAt           DateTime              @default(now())
  sentAt              DateTime?
}
```

## API Endpoints

### Seller Endpoints

**GET /seller/whatsapp/balance-status**
- Get wallet balance and estimated messages remaining
- Returns warnings for low balance

**GET /seller/whatsapp/messages**
- Get WhatsApp message history with filters
- Query params: `kind`, `status`, `startDate`, `endDate`, `page`, `limit`

**GET /seller/whatsapp/costs**
- Get cost summary with breakdown by message type
- Query params: `startDate`, `endDate`

**GET /seller/whatsapp/rates**
- Get current active WhatsApp message rates
- Shows pricing for all message kinds

### Admin Endpoints

**GET /admin/whatsapp-rates**
- Get all WhatsApp rates (active and historical)

**POST /admin/whatsapp-rates**
- Create new WhatsApp message rate
- Body: `{ kind, pricePerMsg, isActive }`

**GET /admin/whatsapp-rates/active**
- Get current active rates summary

## Service Methods

### WhatsAppBillingService

#### createMessageLog()
Create a pending message log before sending.

```typescript
await whatsappBillingService.createMessageLog(
  sellerId,
  WhatsAppMessageKind.INVOICE,
  '+919876543210',
  'unique-idempotency-key',
  { invoiceId: 'inv-123' }
);
```

#### markSentAndCharge()
Mark message as sent and charge wallet (post-send).

```typescript
await whatsappBillingService.markSentAndCharge(
  messageLogId,
  'provider-msg-id-xyz'
);
```

#### markFailed()
Mark message as failed (no charge).

```typescript
await whatsappBillingService.markFailed(
  messageLogId,
  'Provider error: Invalid recipient'
);
```

#### processDeliveryReport()
Handle async delivery reports from provider.

```typescript
await whatsappBillingService.processDeliveryReport(
  'provider-msg-id-xyz',
  'delivered' // or 'failed'
);
```

#### checkBalanceAndWarn()
Check wallet balance and get warnings.

```typescript
const status = await whatsappBillingService.checkBalanceAndWarn(sellerId);
// Returns: { balance, estimatedMessages, warnings, avgCostPerMessage }
```

## Integration Guide

### Step 1: Import WhatsAppBillingModule

```typescript
@Module({
  imports: [WhatsAppBillingModule],
  // ...
})
export class InvoiceModule {}
```

### Step 2: Inject WhatsAppBillingService

```typescript
@Injectable()
export class InvoiceService {
  constructor(
    private readonly whatsappBillingService: WhatsAppBillingService,
  ) {}
}
```

### Step 3: Send WhatsApp Message with Billing

```typescript
async sendInvoiceWhatsApp(invoiceId: string, recipient: string) {
  try {
    // Step 1: Create pending log
    const messageLog = await this.whatsappBillingService.createMessageLog(
      sellerId,
      WhatsAppMessageKind.INVOICE,
      recipient,
      `invoice-${invoiceId}-${Date.now()}`, // Idempotency key
      { invoiceId }
    );

    // Step 2: Send via WhatsApp provider
    try {
      const providerResponse = await this.whatsappProvider.send({
        to: recipient,
        message: 'Your invoice is ready',
      });

      // Step 3: Mark sent and charge (post-send billing)
      const result = await this.whatsappBillingService.markSentAndCharge(
        messageLog.id,
        providerResponse.messageId
      );

      if (result.status === WhatsAppMessageStatus.SENT_BUT_UNPAID) {
        // Warn seller about insufficient balance
        this.logger.warn(`Unpaid message for seller ${sellerId}`);
      }

      return { success: true, messageLog: result };
    } catch (sendError) {
      // Step 3 (failure path): Mark failed, no charge
      await this.whatsappBillingService.markFailed(
        messageLog.id,
        sendError.message
      );
      
      throw sendError;
    }
  } catch (error) {
    this.logger.error('Failed to send WhatsApp invoice', error);
    throw error;
  }
}
```

## Security Considerations

- ✅ **Idempotency**: Unique keys prevent duplicate sends and double charges
- ✅ **Authorization**: JWT + seller/admin guards on all endpoints
- ✅ **Rate Validation**: Prices must be positive, rates are immutable
- ✅ **Atomic Operations**: All wallet operations use database transactions
- ✅ **Audit Trail**: Complete history via walletTransactionId linkage

## Monitoring & Observability

### Key Metrics to Track

- Total messages sent per day/week/month
- Messages by status (CHARGED vs SENT_BUT_UNPAID)
- Average cost per message by kind
- Unpaid message debt by seller
- Low balance warnings triggered
- Failed message rate

### Log Messages

- `Message log created` - Pending log created
- `Message sent and charged` - Successful charge
- `Message sent but unpaid` - Insufficient balance
- `Message marked as failed` - Send failure
- `Message delivery confirmed` - Delivery report success
- `Message delivery failed, refunded` - Late failure refund

## Testing Checklist

- [ ] Create message log with idempotency key
- [ ] Prevent duplicate sends with same idempotency key
- [ ] Charge wallet on successful send (sufficient balance)
- [ ] Track debt on successful send (insufficient balance)
- [ ] Mark failed without charging
- [ ] Process delivery report (success)
- [ ] Process delivery report (late failure with refund)
- [ ] Get balance status with warnings
- [ ] Get message logs with filters
- [ ] Get cost summary with breakdown
- [ ] Admin create rate
- [ ] Admin get active rates

## Future Enhancements

- [ ] Bulk message sending with batch billing
- [ ] WhatsApp template management
- [ ] Message delivery analytics dashboard
- [ ] Auto-recharge on low balance
- [ ] Message quota by subscription plan
- [ ] WhatsApp campaign tracking
- [ ] Message scheduling

## Related Documentation

- [Phase 4 Specification](/docs/gentle-forest.md#phase-4)
- [Wallet Service](/src/wallet/README.md)
- [GuardRail Principles](/docs/GuardRail.md)
