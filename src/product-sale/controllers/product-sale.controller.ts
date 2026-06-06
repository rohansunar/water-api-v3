import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { toAuditActor } from '../../audit-log/audit-log.types';
import { CreateProductSaleDto } from '../dto/create-product-sale.dto';
import { ListProductSaleQueryDto } from '../dto/list-product-sale.dto';
import { ProductSaleSummaryQueryDto } from '../dto/product-sale-summary.dto';
import { UpdateProductSaleDto } from '../dto/update-product-sale.dto';
import { ProductSaleService } from '../services/product-sale.service';
import { WhatsAppSendResult } from '../../whatsapp/services/whatsapp-notification.service';

@Controller('seller/product-sales')
@Roles(UserRole.SELLER)
export class ProductSaleController {
  constructor(private readonly sales: ProductSaleService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListProductSaleQueryDto) {
    return this.sales.list(user.sub, q);
  }

  @Get('summary')
  summary(
    @CurrentUser() user: JwtPayload,
    @Query() q: ProductSaleSummaryQueryDto,
  ) {
    return this.sales.summary(user.sub, q);
  }

  @Post()
  record(@CurrentUser() user: JwtPayload, @Body() dto: CreateProductSaleDto) {
    return this.sales.record(user.sub, dto, toAuditActor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductSaleDto,
  ) {
    return this.sales.update(user.sub, id, dto, toAuditActor(user));
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sales.remove(user.sub, id, toAuditActor(user));
  }

  @Post(':id/send-whatsapp')
  sendWhatsApp(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WhatsAppSendResult> {
    return this.sales.sendWhatsAppNotification(user.sub, id);
  }
}
