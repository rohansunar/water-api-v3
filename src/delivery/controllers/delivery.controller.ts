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
import { DeliveryService } from '../services/delivery.service';
import { BulkDeliveryDto } from '../dto/bulk-delivery.dto';
import { CreateDeliveryDto } from '../dto/create-delivery.dto';
import { DeliverySummaryQueryDto } from '../dto/delivery-summary.dto';
import { FinishDayDto } from '../dto/finish-day.dto';
import { ListDeliveryQueryDto } from '../dto/list-delivery.dto';
import { UpdateDeliveryDto } from '../dto/update-delivery.dto';

@Controller('seller/deliveries')
@Roles(UserRole.SELLER)
export class DeliveryController {
  constructor(private readonly deliveries: DeliveryService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListDeliveryQueryDto) {
    return this.deliveries.list(user.sub, q);
  }

  @Get('summary')
  summary(
    @CurrentUser() user: JwtPayload,
    @Query() q: DeliverySummaryQueryDto,
  ) {
    return this.deliveries.summary(user.sub, q);
  }

  @Post()
  record(@CurrentUser() user: JwtPayload, @Body() dto: CreateDeliveryDto) {
    return this.deliveries.record(user.sub, dto, toAuditActor(user));
  }

  @Post('bulk')
  recordBulk(@CurrentUser() user: JwtPayload, @Body() dto: BulkDeliveryDto) {
    return this.deliveries.recordBulk(user.sub, dto, toAuditActor(user));
  }

  @Post('finish-day')
  finishDay(@CurrentUser() user: JwtPayload, @Body() dto: FinishDayDto) {
    return this.deliveries.finishDay(user.sub, dto, toAuditActor(user));
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeliveryDto,
  ) {
    return this.deliveries.update(user.sub, id, dto, toAuditActor(user));
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.deliveries.remove(user.sub, id, toAuditActor(user));
  }
}
