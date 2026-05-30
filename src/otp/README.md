# OTP Module with SMS Integration

## Overview

This module handles OTP (One-Time Password) generation, verification, and SMS delivery for user authentication.

## Features

- ✅ Secure OTP generation with HMAC hashing
- ✅ Configurable OTP expiration (default: 5 minutes)
- ✅ Rate limiting (max 5 attempts per OTP)
- ✅ SMS delivery via Ninza SMS API
- ✅ Flexible SMS provider architecture (easy to swap providers)
- ✅ Development mode (logs OTP to console instead of sending SMS)
- ✅ Production-ready error handling

## Quick Start

### 1. Configure Environment Variables

Edit your `.env` file:

```env
# For Development (logs OTP to console)
SMS_ENABLED=false

# For Production (sends actual SMS)
SMS_ENABLED=true
SMS_PROVIDER=ninza
NINZA_SMS_API_KEY=your-actual-api-key-here
NINZA_SMS_SENDER_ID=15949
NINZA_SMS_ROUTE=sms
```

### 2. Test in Development

With `SMS_ENABLED=false`, OTPs will be logged to the console:

```bash
npm run start:dev
```

When an OTP is requested, you'll see:
```
[OtpService] OTP for SELLER 9749155545: 123456 (expires in 5m)
```

### 3. Enable SMS in Production

1. Get your API key from Ninza SMS
2. Update `.env`:
   ```env
   SMS_ENABLED=true
   NINZA_SMS_API_KEY=your-actual-api-key
   ```
3. Restart the application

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
    // OTP is automatically sent via SMS (if enabled)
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

## SMS Provider Configuration

### Current Provider: Ninza SMS

**API Endpoint:** `POST https://ninzasms.in.net/auth/send_sms`

**Request Format:**
```json
{
  "sender_id": "15949",
  "numbers": "9749155545",
  "rout": "sms",
  "variables_values": "123456"
}
```

**Headers:**
```
Authorization: API-KEY
Content-Type: application/json
```

### Environment Variables

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `SMS_ENABLED` | Enable/disable SMS sending | `false` | No |
| `SMS_PROVIDER` | SMS provider name | `ninza` | No |
| `NINZA_SMS_API_URL` | Ninza SMS API endpoint | `https://ninzasms.in.net/auth/send_sms` | Yes (if enabled) |
| `NINZA_SMS_API_KEY` | Your Ninza SMS API key | - | Yes (if enabled) |
| `NINZA_SMS_SENDER_ID` | Sender ID for SMS | `15949` | No |
| `NINZA_SMS_ROUTE` | SMS route type | `sms` | No |

## Adding a New SMS Provider

The architecture is designed for easy provider replacement. See [docs/sms-integration.md](./docs/sms-integration.md) for detailed instructions.

**Quick steps:**

1. Create a new provider class implementing `ISmsProvider`
2. Add it to the switch statement in `SmsService` constructor
3. Add provider-specific environment variables
4. Update `SMS_PROVIDER` in `.env`

Example:

```typescript
class NewSmsProvider implements ISmsProvider {
  async sendOtp(phone: string, otp: string): Promise<boolean> {
    // Your implementation
    return true;
  }
}
```

## Security Features

- **HMAC Hashing**: OTP codes are hashed with HMAC-SHA256 before storage
- **Time-based Expiration**: OTPs expire after 5 minutes
- **Attempt Limiting**: Maximum 5 verification attempts per OTP
- **One-time Use**: OTPs are marked as consumed after successful verification
- **Role-based**: OTPs are scoped to user role (SELLER, ADMIN, etc.)

## Error Handling

The service handles errors gracefully:

- **SMS Failure**: If SMS sending fails, the error is logged but the OTP remains valid
- **Network Issues**: Timeouts and network errors are caught and logged
- **Invalid Credentials**: API authentication errors are logged with details

This ensures the authentication flow doesn't break due to SMS provider issues.

## Logging

The service provides detailed logging:

- **Info**: SMS provider initialization, successful deliveries
- **Debug**: SMS sending attempts with phone numbers
- **Warn**: SMS service disabled, SMS sending failures
- **Error**: API errors, network failures

## Testing

### Manual Testing

1. **Development Mode**:
   ```bash
   # Set in .env
   SMS_ENABLED=false
   
   # Start server
   npm run start:dev
   
   # Request OTP via your auth endpoint
   # Check console for OTP code
   ```

2. **Production Mode**:
   ```bash
   # Set in .env
   SMS_ENABLED=true
   NINZA_SMS_API_KEY=your-key
   
   # Start server
   npm run start:prod
   
   # Request OTP - SMS will be sent to the phone number
   ```

### Integration Testing

```typescript
describe('OTP with SMS', () => {
  it('should send SMS when OTP is issued', async () => {
    const phone = '9749155545';
    const role = UserRole.SELLER;
    
    await otpService.issue(phone, role);
    
    // Check SMS was sent (mock or verify logs)
  });
});
```

## Troubleshooting

### OTP not received

1. Check `SMS_ENABLED` is set to `true`
2. Verify `NINZA_SMS_API_KEY` is correct
3. Check application logs for SMS errors
4. Verify phone number format (should match Ninza SMS requirements)

### SMS API errors

Check logs for detailed error messages:
```
[NinzaSmsProvider] Ninza SMS API error: 401 - Invalid API key
```

Common issues:
- Invalid API key
- Insufficient balance
- Invalid phone number format
- Network connectivity issues

### Development mode not working

Ensure `SMS_ENABLED=false` in `.env` and restart the server.

## Future Enhancements

- [ ] SMS template customization
- [ ] Retry logic for failed deliveries
- [ ] Delivery status tracking
- [ ] Multiple provider fallback
- [ ] International phone number support
- [ ] SMS cost tracking
- [ ] Rate limiting per phone number

## Documentation

- [SMS Integration Guide](./docs/sms-integration.md) - Detailed SMS provider documentation
- [Admin Controller Docs](../admin/docs/admin.controller.md) - Admin authentication endpoints
- [Auth Module](../auth/auth.module.ts) - Authentication flow

## Support

For issues or questions:
1. Check the logs for detailed error messages
2. Review the [SMS Integration Guide](./docs/sms-integration.md)
3. Verify environment variables are correctly set
4. Contact Ninza SMS support for API-specific issues
