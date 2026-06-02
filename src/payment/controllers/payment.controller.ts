import { Body, Controller, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { PaymentService } from '../services/payment.service';

@Controller('seller/payments')
@Roles(UserRole.SELLER)
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Post()
  record(@CurrentUser() user: JwtPayload, @Body() dto: CreatePaymentDto) {
    return this.payments.record(user.sub, dto);
  }
}
