import { Controller, Get, Query } from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminProductSaleService } from '../services/admin-product-sale.service';
import { AdminListProductSaleQueryDto } from '../dto/admin-list-product-sale.dto';

@Controller('admin/product-sales')
@Roles(ADMIN_ROLE)
export class AdminProductSaleController {
  constructor(private readonly service: AdminProductSaleService) {}

  @Get()
  list(@Query() query: AdminListProductSaleQueryDto) {
    return this.service.list(query);
  }
}
