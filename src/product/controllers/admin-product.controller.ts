import { Controller, Get, Query } from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminProductService } from '../services/admin-product.service';
import { AdminListProductQueryDto } from '../dto/admin-list-product.dto';

@Controller('admin/products')
@Roles(ADMIN_ROLE)
export class AdminProductController {
  constructor(private readonly service: AdminProductService) {}

  @Get()
  list(@Query() query: AdminListProductQueryDto) {
    return this.service.list(query);
  }
}
