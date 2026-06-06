import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class VerifyRazorpayPaymentDto {
  @ApiProperty({
    description: 'Razorpay order ID returned from create order API',
    example: 'order_abc123',
  })
  @IsString()
  @IsNotEmpty()
  razorpay_order_id: string;

  @ApiProperty({
    description: 'Razorpay payment ID from the checkout callback',
    example: 'pay_xyz789',
  })
  @IsString()
  @IsNotEmpty()
  razorpay_payment_id: string;

  @ApiProperty({
    description: 'Razorpay signature from the checkout callback',
    example: 'sha256_signature_here',
  })
  @IsString()
  @IsNotEmpty()
  razorpay_signature: string;
}
