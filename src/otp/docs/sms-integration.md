# SMS Integration Documentation

## Overview

The SMS service provides a flexible, provider-agnostic way to send OTP messages. It's designed to be easily extensible for future SMS provider replacements.

## Current Provider: Ninza SMS

### API Details
- **Endpoint**: `POST https://ninzasms.in.net/auth/send_sms`
- **Authentication**: API Key in `Authorization` header
- **Request Format**:
```json
{
  "sender_id": "15949",
  "numbers": "9749155545",
  "rout": "sms",
  "variables_values": "123456"
}
```

### Configuration

Add the following environment variables to your `.env` file:

```env
# SMS Configuration
SMS_ENABLED=true                    # Set to 'false' to disable SMS (dev mode)
SMS_PROVIDER=ninza                  # Current provider

# Ninza SMS API Configuration
NINZA_SMS_API_URL=https://ninzasms.in.net/auth/send_sms
NINZA_SMS_API_KEY=your-api-key-here
NINZA_SMS_SENDER_ID=15949
NINZA_SMS_ROUTE=sms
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

## Usage

The SMS service is automatically integrated into the OTP flow. When an OTP is issued:

1. OTP code is generated and stored in database
2. SMS is sent via the configured provider
3. If SMS fails, a warning is logged but OTP remains valid
4. In development mode (`SMS_ENABLED=false`), OTP is only logged to console

## Adding a New SMS Provider

To add a new SMS provider in the future:

### 1. Create a Provider Class

Implement the `ISmsProvider` interface in `sms.service.ts`:

```typescript
class NewSmsProvider implements ISmsProvider {
  constructor(config: { /* provider-specific config */ }) {
    // Initialize provider
  }

  async sendOtp(phone: string, otp: string): Promise<boolean> {
    // Implement SMS sending logic
    return true;
  }
}
```

### 2. Add Provider to SmsService Constructor

```typescript
constructor(private readonly configService: ConfigService) {
  const providerType = this.configService.get<string>('SMS_PROVIDER', 'ninza');
  
  switch (providerType) {
    case 'ninza':
      this.provider = new NinzaSmsProvider({ /* ... */ });
      break;
    case 'new-provider':
      this.provider = new NewSmsProvider({ /* ... */ });
      break;
    default:
      throw new Error(`Unknown SMS provider: ${providerType}`);
  }
}
```

### 3. Add Environment Variables

Add provider-specific environment variables to `.env`:

```env
SMS_PROVIDER=new-provider
NEW_PROVIDER_API_KEY=your-key
NEW_PROVIDER_API_URL=https://api.example.com
```

### 4. Update Documentation

Update this file with the new provider's configuration and usage details.

## Testing

### Development Mode
Set `SMS_ENABLED=false` to disable actual SMS sending. OTPs will be logged to console:
```
[OtpService] OTP for SELLER 9749155545: 123456 (expires in 5m)
```

### Production Mode
Set `SMS_ENABLED=true` and configure the API key:
```env
SMS_ENABLED=true
NINZA_SMS_API_KEY=your-actual-api-key
```

## Error Handling

- If SMS sending fails, the error is logged but the OTP remains valid
- Users can still verify their OTP even if SMS delivery fails
- This ensures the authentication flow doesn't break due to SMS provider issues

## Logging

The service logs:
- SMS sending attempts (debug level)
- Successful SMS deliveries (info level)
- SMS failures (error level)
- Provider initialization (info level)

## Security Notes

1. **API Keys**: Never commit actual API keys to version control
2. **Phone Numbers**: Phone numbers are logged in development but should be masked in production logs
3. **OTP Codes**: OTP codes are only logged in development mode
4. **Rate Limiting**: Consider implementing rate limiting at the SMS provider level

## Future Enhancements

- [ ] Add SMS template support for customizable messages
- [ ] Implement retry logic for failed SMS deliveries
- [ ] Add SMS delivery status tracking
- [ ] Support multiple SMS providers with fallback
- [ ] Add phone number validation and formatting
- [ ] Implement SMS cost tracking and monitoring
- [ ] Add support for international phone numbers
