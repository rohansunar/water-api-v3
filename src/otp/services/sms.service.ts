import { Injectable, Logger } from '@nestjs/common';

/**
 * SMS Service Interface
 * Implement this interface to create new SMS providers
 */
export interface ISmsProvider {
  sendOtp(phone: string, otp: string): Promise<boolean>;
}

/**
 * Ninza SMS Provider Implementation
 */
class NinzaSmsProvider implements ISmsProvider {
  private readonly logger = new Logger(NinzaSmsProvider.name);
  private readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly senderId: string;
  private readonly route: string;

  constructor(config: {
    apiUrl: string;
    apiKey: string;
    senderId: string;
    route: string;
  }) {
    this.apiUrl = config.apiUrl;
    this.apiKey = config.apiKey;
    this.senderId = config.senderId;
    this.route = config.route;
  }

  async sendOtp(phone: string, otp: string): Promise<boolean> {
    try {
      const payload = {
        sender_id: this.senderId,
        numbers: phone,
        rout: this.route,
        variables_values: otp,
      };

      this.logger.debug(`Sending OTP to ${phone} via Ninza SMS`);

      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: this.apiKey,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        this.logger.error(
          `Ninza SMS API error: ${response.status} - ${errorText}`,
        );
        return false;
      }

      const result = await response.json();
      this.logger.log(
        `SMS sent successfully to ${phone}: ${JSON.stringify(result)}`,
      );
      return true;
    } catch (error) {
      this.logger.error(`Failed to send SMS to ${phone}:`, error);
      return false;
    }
  }
}

/**
 * SMS Service
 * Manages SMS sending with pluggable providers
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly provider: ISmsProvider;
  private readonly enabled: boolean;

  constructor() {
    this.enabled = process.env.SMS_ENABLED === 'true';

    if (this.enabled) {
      const providerType = process.env.SMS_PROVIDER ?? 'ninza';

      switch (providerType) {
        case 'ninza':
          this.provider = new NinzaSmsProvider({
            apiUrl:
              process.env.NINZA_SMS_API_URL ??
              'https://ninzasms.in.net/auth/send_sms',
            apiKey: process.env.NINZA_SMS_API_KEY ?? '',
            senderId: process.env.NINZA_SMS_SENDER_ID ?? '15949',
            route: process.env.NINZA_SMS_ROUTE ?? 'sms',
          });
          this.logger.log('SMS Service initialized with Ninza SMS provider');
          break;
        default:
          throw new Error(`Unknown SMS provider: ${providerType}`);
      }
    } else {
      this.logger.warn('SMS Service is disabled');
    }
  }

  /**
   * Send OTP via SMS
   * @param phone - Phone number (with or without country code)
   * @param otp - OTP code to send
   * @returns Promise<boolean> - true if sent successfully
   */
  async sendOtp(phone: string, otp: string): Promise<boolean> {
    if (!this.enabled) {
      this.logger.debug(
        `SMS disabled - would send OTP ${otp} to ${phone} (dev mode)`,
      );
      return true;
    }

    if (!this.provider) {
      this.logger.error('SMS provider not initialized');
      return false;
    }

    return await this.provider.sendOtp(phone, otp);
  }

  /**
   * Check if SMS service is enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }
}
