import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * DTO for admin wallet adjustment (positive or negative)
 */
export class AdjustWalletDto {
  @ApiProperty({
    description:
      'Adjustment amount (positive to add, negative to deduct, cannot be zero)',
    example: -50.0,
    minimum: -999999.99,
    maximum: 999999.99,
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-999999.99)
  @Max(999999.99)
  @ValidateIf((o) => o.amount !== 0)
  amount: number;

  @ApiProperty({
    description:
      'Mandatory reason for adjustment (for audit trail and seller notification)',
    example: 'Correction for duplicate charge on 2026-05-25',
  })
  @IsString()
  @IsNotEmpty()
  reason: string;

  @ApiProperty({
    description:
      'Support ticket or case reference number (required for audit trail)',
    example: 'support_ticket_789',
  })
  @IsString()
  @IsNotEmpty()
  reference: string;
}
