# OTP Module

## Overview

This module handles OTP (One-Time Password) generation, verification, and WhatsApp delivery for user authentication.

## Features

- ✅ Secure OTP generation with HMAC hashing
- ✅ Configurable OTP expiration (default: 5 minutes)
- ✅ Rate limiting (max 5 attempts per OTP)
- ✅ OTP lockout after failed attempts (2 minutes)
- ✅ WhatsApp delivery for seller authentication
- ✅ Development mode (logs OTP to console instead of sending)

## Quick Start

### 1. Configure Environment Variables

Edit your `.env` file:

```env
# OTP Configuration
OTP_HMAC_SECRET=your-secret-key-for-hashing-otp-codes
```

### 2. Test in Development

```bash
npm run start:dev
```

When an OTP is requested, you'll see:
```
[OtpService] OTP for SELLER 9749155545: 123456 (expires in 5m)
```

In development mode, OTPs are logged to console only. In production, OTPs are sent via WhatsApp.

### 3. Production Mode

No additional configuration needed. OTPs are automatically sent via WhatsApp to sellers in production.

## Usage

The OTP service is globally available and automatically integrated into the authentication flow.

### Issuing an OTP

```typescript
import { OtpService } from './otp/services/otp.service';

@Injectable()
export class AuthService {
  constructor(private readonly otpService: OtpService) {}

  async sendLoginOtp(phone: string, role: UserRole) {
    await this.otpService.issue(phone, role);
    // OTP is sent via WhatsApp for SELLER role
  }
}
```

### Verifying an OTP

```typescript
async verifyLoginOtp(phone: string, role: UserRole, code: string) {
  await this.otpService.verify(phone, role, code);
  // Throws UnauthorizedException if invalid/expired
}
```

## WhatsApp OTP Sending

For SELLER role in production:
1. OTP code is generated and stored in database
2. OTP is sent via WhatsApp to the seller's registered phone
3. Message format: `Your verification code is: {code}\n\nThis code expires in 5 minutes.`

Note: Authentication OTPs are sent for free and do not charge the seller's wallet. Wallet charges apply only to business notification messages (DELIVERY, INVOICE, SALE).

## Security Features

- **HMAC Hashing**: OTP codes are hashed with HMAC-SHA256 before storage
- **Time-based Expiration**: OTPs expire after 5 minutes
- **Attempt Limiting**: Maximum 5 verification attempts per OTP
- **One-time Use**: OTPs are marked as consumed after successful verification
- **Role-based**: OTPs are scoped to user role (SELLER, ADMIN, etc.)
- **Phone Lockout**: After 5 failed attempts, phone is locked for 2 minutes

## Error Handling

The service handles errors gracefully:
- **WhatsApp Failure**: If WhatsApp sending fails, the error is logged but the OTP remains valid
- **Network Issues**: Timeouts and network errors are caught and logged
- **Invalid Credentials**: Errors are logged with details

This ensures the authentication flow doesn't break due to WhatsApp provider issues.

## Testing

### Manual Testing

1. **Development Mode**:
   ```bash
   npm run start:dev
   # Request OTP via your auth endpoint
   # Check console for OTP code
   ```

2. **Production Mode**:
   - OTPs are sent via WhatsApp
   - Ensure phone number is registered in seller profile

### Integration Testing

```typescript
describe('OTP with WhatsApp', () => {
  it('should send OTP via WhatsApp when OTP is issued', async () => {
    const phone = '9749155545';
    const role = UserRole.SELLER;
    
    await otpService.issue(phone, role);
    
    // Check WhatsApp was sent (verify logs or mock)
  });
});
```

## Troubleshooting

### OTP not received

1. Verify seller has a registered phone number in profile
2. Check application logs for WhatsApp errors
3. Verify phone number format

### WhatsApp API errors

Check logs for detailed error messages:
```
[WhatsAppService] Failed to send WhatsApp message...
```

Common issues:
- Network connectivity issues
- Invalid phone number format

## Documentation

- [Auth Controller](../auth/auth.controller.ts) - Authentication endpoints
- [WhatsApp Service](../../whatsapp/services/whatsapp.service.ts) - WhatsApp provider integration