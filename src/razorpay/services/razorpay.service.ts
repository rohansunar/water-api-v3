import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import Razorpay from 'razorpay';

export interface CreateOrderInput {
  amount: number;
  currency?: string;
  receipt?: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
  created_at: number;
}

export interface VerifyPaymentInput {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  private readonly razorpay: Razorpay | null;

  constructor() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      this.logger.warn(
        'RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET not set. Razorpay integration will not work.',
      );
      this.razorpay = null;
      return;
    }

    this.razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }

  async createOrder(input: CreateOrderInput): Promise<RazorpayOrder> {
    if (!this.razorpay) {
      throw new InternalServerErrorException('Payment gateway not configured');
    }

    const amountInPaise = Math.round(input.amount * 100);

    if (amountInPaise < 100) {
      throw new BadRequestException('Minimum top-up amount is ₹1.00');
    }

    try {
      const order = await this.razorpay.orders.create({
        amount: amountInPaise,
        currency: input.currency || 'INR',
        receipt: input.receipt || `topup_${Date.now()}`,
        notes: input.notes || {},
      });

      this.logger.log(
        `Razorpay order created: ${order.id} for ₹${input.amount}`,
      );

      return {
        id: order.id,
        amount: Number(order.amount),
        amount_paid: Number(order.amount_paid || 0),
        amount_due: Number(order.amount_due || order.amount),
        currency: order.currency,
        receipt: order.receipt || '',
        status: order.status,
        created_at: order.created_at,
      };
    } catch (error) {
      this.logger.error('Failed to create Razorpay order', error);
      throw new InternalServerErrorException(
        'Failed to create payment order. Please try again.',
      );
    }
  }

  verifyPayment(input: VerifyPaymentInput): boolean {
    if (!this.razorpay) {
      throw new InternalServerErrorException('Payment gateway not configured');
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      input;

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      throw new InternalServerErrorException(
        'Payment gateway secret not configured',
      );
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    return expectedSignature === razorpay_signature;
  }

  async getPayment(paymentId: string) {
    if (!this.razorpay) {
      throw new InternalServerErrorException('Payment gateway not configured');
    }

    try {
      const payment = await this.razorpay.payments.fetch(paymentId);
      return payment;
    } catch (error) {
      this.logger.error(`Failed to fetch payment ${paymentId}`, error);
      return null;
    }
  }

  isConfigured(): boolean {
    return this.razorpay !== null;
  }
}
