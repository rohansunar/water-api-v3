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
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CustomerInvoiceQueryDto } from '../dto/customer-invoice.dto';
import { ListInvoiceQueryDto } from '../dto/list-invoice.dto';
import { InvoiceService } from '../services/invoice.service';

@Controller('seller/invoices')
@Roles(UserRole.SELLER)
export class InvoiceController {
  constructor(private readonly invoices: InvoiceService) {}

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
