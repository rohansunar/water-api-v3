import { PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

// Payload to record a customer payment.
// NOTE: there is no `paymentDate` — a payment is timestamped by when it
// is recorded (`Payment.createdAt`). `transactionId` is optional at the
// shape level; the "digital methods must carry a transactionId" rule is
// enforced in PaymentService (kept there so it is unit-testable).
export class CreatePaymentDto {
  @IsUUID()
  customerId!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  // How the customer paid. Defaults to CASH when omitted.
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  // Bank/UPI/card/cheque reference for reconciliation. Required by the
  // service for every non-cash, non-other method.
  @IsOptional()
  @IsString()
  @MaxLength(120)
  transactionId?: string;

  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;

  @IsOptional()
  @IsBoolean()
  sendWhatsApp?: boolean;
}
