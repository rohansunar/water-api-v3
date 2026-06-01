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
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';
import { InvoiceService } from '../services/invoice.service';
import { InvoiceStorageService } from '../services/invoice-storage.service';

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

  @Get(':id/pdf')
  async downloadPdf(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, sellerId: user.sub },
      select: { id: true, invoicePdfPath: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (!invoice.invoicePdfPath) {
      throw new NotFoundException('Invoice PDF has not been generated yet');
    }

    const buffer = await this.invoiceStorage.downloadPdfBuffer(
      invoice.invoicePdfPath,
    );

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="invoice-${id}.pdf"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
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
}
