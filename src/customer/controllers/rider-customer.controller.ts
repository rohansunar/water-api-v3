import { Body, Controller, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { UpdateCustomerGeopointDto } from '../dto/update-customer-geopoint.dto';
import { CustomerService } from '../services/customer.service';

@Controller('rider/customers')
@Roles(UserRole.RIDER)
export class RiderCustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Patch(':id/geopoint')
  updateGeopoint(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerGeopointDto,
  ) {
    return this.customers.updateGeopointForRider(user.sub, id, dto);
  }
}

