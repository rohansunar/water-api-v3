import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { WhatsAppSendResult } from '../../whatsapp/services/whatsapp-notification.service';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { ListPaymentQueryDto } from '../dto/list-payment.dto';
import { PaymentService } from '../services/payment.service';

@Controller('seller/payments')
@Roles(UserRole.SELLER)
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListPaymentQueryDto) {
    return this.payments.list(user.sub, q);
  }

  @Post()
  record(@CurrentUser() user: JwtPayload, @Body() dto: CreatePaymentDto) {
    return this.payments.record(user.sub, dto);
  }

  @Post(':id/send-whatsapp')
  sendWhatsApp(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WhatsAppSendResult> {
    return this.payments.sendWhatsAppNotification(user.sub, id);
  }
}
