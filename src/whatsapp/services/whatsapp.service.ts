import { Injectable, Logger } from '@nestjs/common';

/**
 * WhatsApp Provider Service
 * Abstracts WhatsApp provider integration (Twilio, MessageBird, WATI, etc.)
 *
 * This service handles the actual message sending through external providers.
 * Billing logic is separate in WhatsAppBillingService.
 *
 * Current Implementation: Console logging (development mode)
 * Production: Replace with actual provider SDK calls
 */
@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  /**
   * Send text message via WhatsApp
   *
   * @param recipient - Phone number (E.164 format recommended: +919749155545)
   * @param message - Message text content
   * @param idempotencyKey - Unique key for retry safety
   * @returns Provider message ID on success
   * @throws Error if send fails
   */
  async sendTextMessage(
    recipient: string,
    message: string,
    idempotencyKey?: string,
  ): Promise<string> {
    try {
      this.logger.log(
        `Sending WhatsApp message to ${recipient} (idempotency: ${idempotencyKey})`,
      );

      // TODO: Replace with actual provider integration
      // Example with Twilio:
      // const result = await twilioClient.messages.create({
      //   from: 'whatsapp:+14155238886',
      //   to: `whatsapp:${recipient}`,
      //   body: message
      // });
      // return result.sid;

      // Development mode: Simulate successful send
      const mockProviderMessageId = `mock_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      this.logger.log(
        `WhatsApp message sent successfully: provider_id=${mockProviderMessageId}`,
      );

      return mockProviderMessageId;
    } catch (error) {
      this.logger.error(
        `Failed to send WhatsApp message to ${recipient}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new Error(`WhatsApp send failed: ${(error as Error).message}`);
    }
  }

  /**
   * Send template message via WhatsApp
   * Templates are pre-approved messages with variable placeholders
   *
   * @param recipient - Phone number
   * @param templateId - Provider's template identifier
   * @param variables - Template variable values
   * @param idempotencyKey - Unique key for retry safety
   * @returns Provider message ID on success
   */
  async sendTemplateMessage(
    recipient: string,
    templateId: string,
    variables: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<string> {
    try {
      this.logger.log(
        `Sending WhatsApp template ${templateId} to ${recipient} (idempotency: ${idempotencyKey})`,
      );

      // TODO: Replace with actual provider template API
      // Example with Twilio Content API:
      // const result = await twilioClient.messages.create({
      //   from: 'whatsapp:+14155238886',
      //   to: `whatsapp:${recipient}`,
      //   contentSid: templateId,
      //   contentVariables: JSON.stringify(variables)
      // });
      // return result.sid;

      // Development mode: Simulate successful send
      const mockProviderMessageId = `mock_template_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      this.logger.log(
        `WhatsApp template sent successfully: provider_id=${mockProviderMessageId}`,
      );

      return mockProviderMessageId;
    } catch (error) {
      this.logger.error(
        `Failed to send WhatsApp template to ${recipient}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new Error(
        `WhatsApp template send failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Send media message via WhatsApp (image, document, etc.)
   *
   * @param recipient - Phone number
   * @param mediaUrl - Public URL of the media file
   * @param caption - Optional caption text
   * @param idempotencyKey - Unique key for retry safety
   * @returns Provider message ID on success
   */
  async sendMediaMessage(
    recipient: string,
    mediaUrl: string,
    caption?: string,
    idempotencyKey?: string,
  ): Promise<string> {
    try {
      this.logger.log(
        `Sending WhatsApp media to ${recipient}: ${mediaUrl} (idempotency: ${idempotencyKey})`,
      );

      // TODO: Replace with actual provider media API
      // Example with Twilio:
      // const result = await twilioClient.messages.create({
      //   from: 'whatsapp:+14155238886',
      //   to: `whatsapp:${recipient}`,
      //   mediaUrl: [mediaUrl],
      //   body: caption || ''
      // });
      // return result.sid;

      // Development mode: Simulate successful send
      const mockProviderMessageId = `mock_media_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      this.logger.log(
        `WhatsApp media sent successfully: provider_id=${mockProviderMessageId}`,
      );

      return mockProviderMessageId;
    } catch (error) {
      this.logger.error(
        `Failed to send WhatsApp media to ${recipient}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new Error(
        `WhatsApp media send failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Validate phone number format
   * Basic validation before sending
   *
   * @param phone - Phone number to validate
   * @returns true if valid format
   */
  validatePhoneNumber(phone: string): boolean {
    // Basic validation: should contain only digits, +, and spaces
    // More robust validation should use libphonenumber or similar
    const cleaned = phone.replace(/[\s\-\(\)]/g, '');
    return /^\+?[1-9]\d{1,14}$/.test(cleaned);
  }

  /**
   * Format phone number to E.164 standard
   * Example: 9749155545 -> +919749155545
   *
   * @param phone - Phone number to format
   * @param defaultCountryCode - Default country code if not present (e.g., '91' for India)
   * @returns Formatted phone number
   */
  formatPhoneNumber(phone: string, defaultCountryCode = '91'): string {
    const cleaned = phone.replace(/[\s\-\(\)]/g, '');

    // Already has + prefix
    if (cleaned.startsWith('+')) {
      return cleaned;
    }

    // Already has country code without +
    if (cleaned.length > 10) {
      return `+${cleaned}`;
    }

    // Add default country code
    return `+${defaultCountryCode}${cleaned}`;
  }
}
