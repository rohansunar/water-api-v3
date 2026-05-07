import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { CreateProductSaleDto } from '../dto/create-product-sale.dto';
import { ListProductSaleQueryDto } from '../dto/list-product-sale.dto';
import { ProductSaleService } from '../services/product-sale.service';

@Controller('seller/product-sales')
@Roles(UserRole.SELLER)
export class ProductSaleController {
  constructor(private readonly sales: ProductSaleService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListProductSaleQueryDto) {
    return this.sales.list(user.sub, q);
  }

  @Post()
  record(@CurrentUser() user: JwtPayload, @Body() dto: CreateProductSaleDto) {
    return this.sales.record(user.sub, dto);
  }
}
