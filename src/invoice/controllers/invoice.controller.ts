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
import { CustomerInvoiceQueryDto } from '../dto/customer-invoice.dto';
import { GenerateInvoiceDto } from '../dto/generate-invoice.dto';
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

  // Returns this customer's invoices for the last 12 months
  // (no line items; customer trimmed to name only).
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

  @Post('generate')
  generate(@CurrentUser() user: JwtPayload, @Body() dto: GenerateInvoiceDto) {
    return this.invoices.generate(user.sub, dto);
  }

  @Post('customer/:customerId/generate')
  generateForCustomer(
    @CurrentUser() user: JwtPayload,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: CustomerInvoiceQueryDto,
  ) {
    return this.invoices.generateForCustomer(user.sub, customerId, dto.month);
  }
}
