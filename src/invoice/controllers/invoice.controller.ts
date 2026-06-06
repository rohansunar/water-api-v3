import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CustomerInvoiceQueryDto } from '../dto/customer-invoice.dto';
import { BulkSendWhatsAppDto } from '../dto/bulk-send-whatsapp.dto';
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';
import { InvoiceService } from '../services/invoice.service';
import { InvoiceStorageService } from '../services/invoice-storage.service';
import { WhatsAppSendResult } from '../../whatsapp/services/whatsapp-notification.service';

@Controller('seller/invoices')
@Roles(UserRole.SELLER)
export class InvoiceController {
  constructor(
    private readonly invoices: InvoiceService,
    private readonly prisma: PrismaService,
    private readonly invoiceStorage: InvoiceStorageService,
  ) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListInvoiceQueryDto) {
    return this.invoices.list(user.sub, q);
  }

  @Get('customer/:customerId')
  getForCustomer(
    @CurrentUser() user: JwtPayload,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.invoices.getForCustomer(user.sub, customerId);
  }

  @Get(':id')
  getOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoices.getOne(user.sub, id);
  }

  @Post('customer/:customerId/generate')
  @HttpCode(HttpStatus.CREATED)
  generateForCustomer(
    @CurrentUser() user: JwtPayload,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: CustomerInvoiceQueryDto,
  ) {
    return this.invoices.generateForCustomer(user.sub, customerId, dto.month);
  }

  @Post(':id/send-whatsapp')
  async sendWhatsApp(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WhatsAppSendResult> {
    return this.invoices.sendWhatsAppNotification(user.sub, id);
  }

  @Post('bulk-send-whatsapp')
  async bulkSendWhatsApp(
    @CurrentUser() user: JwtPayload,
    @Body() dto: BulkSendWhatsAppDto,
  ) {
    return this.invoices.bulkSendWhatsApp(user.sub, dto);
  }
}
