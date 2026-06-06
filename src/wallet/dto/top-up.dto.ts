import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
} from 'class-validator';

/**
 * DTO for admin wallet top-up operation
 */
export class TopUpWalletDto {
  @ApiProperty({
    description: 'Amount to add to wallet (must be positive)',
    example: 500.0,
    minimum: 0.01,
    maximum: 999999.99,
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(999999.99)
  amount: number;

  @ApiProperty({
    description:
      'Payment reference (e.g., Razorpay order ID, bank transaction ID)',
    example: 'razorpay_order_abc123',
  })
  @IsString()
  @IsNotEmpty()
  reference: string;

  @ApiProperty({
    description: 'Optional note explaining the top-up',
    example: 'Manual top-up after payment verification',
    required: false,
  })
  @IsString()
  @IsOptional()
  note?: string;
}
