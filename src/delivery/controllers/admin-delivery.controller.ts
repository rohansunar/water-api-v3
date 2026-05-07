import { Controller, Get, Query } from '@nestjs/common';
import { ADMIN_ROLE } from '../../auth/auth.types';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AdminListDeliveryQueryDto } from '../dto/admin-list-delivery.dto';
import { AdminDeliveryService } from '../services/admin-delivery.service';

@Controller('admin/deliveries')
@Roles(ADMIN_ROLE)
export class AdminDeliveryController {
  constructor(private readonly service: AdminDeliveryService) {}

  @Get()
  list(@Query() query: AdminListDeliveryQueryDto) {
    return this.service.list(query);
  }
}
