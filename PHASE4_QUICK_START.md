# Phase 4 Quick Start Guide

## What Was Implemented?

Phase 4: **WhatsApp Rate and Post-Send Billing System**

A complete post-send billing solution where sellers are charged for WhatsApp messages **after successful delivery** instead of before.

---

## Quick Setup (3 Steps)

### 1. Regenerate Prisma Client (Already Done ✅)
```bash
npm run prisma:generate
```

### 2. Create Database Migration
```bash
npm run prisma:migrate
# Name it: "add_whatsapp_billing"
```

### 3. Seed WhatsApp Rates
```bash
npx ts-node scripts/seed-whatsapp-rates.ts
```

**Default Rates:**
- DELIVERY: ₹1.50
- SALE: ₹1.50
- INVOICE: ₹2.00
- OTP: ₹0.50
- NOTIFICATION: ₹1.00
- OTHER: ₹1.50

---

## How It Works (3-Step Flow)

### Step 1: Create Pending Log
```typescript
const log = await whatsappBillingService.createMessageLog(
  sellerId,
  WhatsAppMessageKind.INVOICE,
  '+919876543210',
  'unique-idempotency-key',
  { invoiceId: 'inv-123' }
);
// Status: PENDING
```

### Step 2: Send Message
```typescript
try {
  const response = await whatsappProvider.send({
    to: recipient,
    message: 'Your invoice is ready'
  });
  
  // Step 3a: Mark sent and charge (POST-SEND BILLING)
  await whatsappBillingService.markSentAndCharge(
    log.id,
    response.messageId
  );
  // Status: CHARGED (if sufficient balance)
  // Status: SENT_BUT_UNPAID (if insufficient balance - debt tracked)
  
} catch (error) {
  // Step 3b: Mark failed (NO CHARGE)
  await whatsappBillingService.markFailed(log.id, error.message);
  // Status: FAILED
}
```

---

## API Endpoints

### For Sellers (Read-Only)

```bash
# Check balance and warnings
GET /seller/whatsapp/balance-status
# Response: { balance, estimatedMessages, warnings, avgCostPerMessage }

# Get message history
GET /seller/whatsapp/messages?kind=INVOICE&page=1&limit=20

# Get cost summary
GET /seller/whatsapp/costs?startDate=2026-01-01&endDate=2026-01-31

# Get current rates
GET /seller/whatsapp/rates
```

### For Admins

```bash
# Get all rates
GET /admin/whatsapp-rates

# Create new rate
POST /admin/whatsapp-rates
Body: { "kind": "INVOICE", "pricePerMsg": 2.50, "isActive": true }

# Get active rates
GET /admin/whatsapp-rates/active
```

---

## Integration in Your Module

### 1. Import Module
```typescript
@Module({
  imports: [WhatsAppBillingModule],
})
export class InvoiceModule {}
```

### 2. Inject Service
```typescript
constructor(
  private readonly whatsappBillingService: WhatsAppBillingService,
) {}
```

### 3. Use the 3-Step Flow
See "How It Works" section above.

---

## Message Statuses

| Status | Meaning | Wallet Charged? |
|--------|---------|-----------------|
| PENDING | Log created, not sent yet | No |
| SENT | Provider accepted message | No (intermediate) |
| CHARGED | Wallet successfully deducted | Yes ✅ |
| SENT_BUT_UNPAID | Sent but insufficient balance | No (debt tracked) |
| FAILED | Send failed | No |
| DELIVERED | Final delivery confirmed | Already charged |
| DELIVERED_BUT_FAILED | Late failure, refunded | Refunded |

---

## Key Benefits

✅ **Better UX:** Only pay for successfully sent messages  
✅ **No Refunds Needed:** Failed sends don't charge wallet  
✅ **Debt Tracking:** SENT_BUT_UNPAID status for transparency  
✅ **Idempotency:** Prevent duplicate charges  
✅ **Complete Audit Trail:** Balance snapshots + wallet transaction links  
✅ **Flexible Pricing:** Configurable rates per message kind

---

## Files Structure

```
src/whatsapp-billing/
├── services/
│   └── whatsapp-billing.service.ts       # Core billing logic (479 lines)
├── controllers/
│   ├── seller-whatsapp.controller.ts     # Seller endpoints
│   └── admin-whatsapp-rate.controller.ts # Admin rate management
├── dto/
│   ├── create-rate.dto.ts
│   ├── message-query.dto.ts
│   └── cost-summary-query.dto.ts
├── interfaces/
│   └── whatsapp-billing.interface.ts
├── whatsapp-billing.module.ts
└── README.md                             # Comprehensive documentation
```

---

## Testing

### Manual Test Flow

1. **Check balance**
   ```bash
   GET /seller/whatsapp/balance-status
   ```

2. **Send a test message** (via your integration)
   - Should create PENDING log
   - Then CHARGED or SENT_BUT_UNPAID

3. **Check message logs**
   ```bash
   GET /seller/whatsapp/messages
   ```

4. **Check cost summary**
   ```bash
   GET /seller/whatsapp/costs
   ```

### Unit Test Scenarios
- [ ] Create message log with idempotency key
- [ ] Prevent duplicate sends with same key
- [ ] Charge wallet on successful send (sufficient balance)
- [ ] Track debt on successful send (insufficient balance)
- [ ] Mark failed without charging
- [ ] Process delivery report (success)
- [ ] Process delivery report (late failure with refund)

---

## Common Questions

**Q: When is the wallet charged?**  
A: After the WhatsApp provider confirms successful send, not before.

**Q: What happens if wallet has insufficient balance?**  
A: Message is still sent (if provider accepts), but status = SENT_BUT_UNPAID (debt tracked).

**Q: Can duplicate messages be sent?**  
A: No, idempotency keys prevent duplicates.

**Q: Are failed sends charged?**  
A: No, only successful sends are charged.

**Q: Can I change rates?**  
A: Yes, admins can create new rates via POST /admin/whatsapp-rates

---

## Monitoring

### Key Metrics
- Total messages sent per day
- Success rate (CHARGED / total)
- Debt rate (SENT_BUT_UNPAID / total)
- Average cost per message
- Unpaid message debt by seller

### Log Messages to Watch
```
✅ Message log created
✅ Message sent and charged
⚠️  Message sent but unpaid (insufficient balance)
❌ Message marked as failed
✅ Message delivery confirmed
```

---

## Next Steps

**Phase 5 - WhatsApp Provider Integration:**
- Implement provider abstraction layer
- Integrate actual WhatsApp Business API
- Handle delivery report webhooks
- Message template management
- Plan-based access control

---

## Need More Details?

- **Architecture & Design:** See `PHASE4_IMPLEMENTATION.md`
- **Complete Documentation:** See `src/whatsapp-billing/README.md`
- **Code Comments:** Check inline comments in service file

---

**Build Status:** ✅ 0 Errors  
**Ready for:** Migration → Seed Rates → Testing → Phase 5

