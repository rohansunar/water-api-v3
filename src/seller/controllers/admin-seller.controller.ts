import { Controller, Get, Query } from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminSellerService } from '../services/admin-seller.service';
import { AdminListSellerQueryDto } from '../dto/admin-list-seller.dto';

@Controller('admin/sellers')
@Roles(ADMIN_ROLE)
export class AdminSellerController {
  constructor(private readonly service: AdminSellerService) {}

  @Get()
  list(@Query() query: AdminListSellerQueryDto) {
    return this.service.list(query);
  }
}
