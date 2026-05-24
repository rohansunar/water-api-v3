import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { toAuditActor } from '../../audit-log/audit-log.types';
import { CustomerService } from '../services/customer.service';
import { AdjustJarBalanceDto } from '../dto/adjust-jar-balance.dto';
import { CreateCustomerDto } from '../dto/create-customer.dto';
import { ListCustomerQueryDto } from '../dto/list-customer.dto';
import { UpdateCustomerDto } from '../dto/update-customer.dto';

const MAX_CSV_BYTES = 5 * 1024 * 1024;

@Controller('seller/customers')
@Roles(UserRole.SELLER)
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() query: ListCustomerQueryDto) {
    return this.customers.list(user.sub, query);
  }

  @Get(':id')
  getOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customers.getOne(user.sub, id);
  }

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateCustomerDto) {
    return this.customers.create(user.sub, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customers.update(user.sub, id, dto);
  }

  @Delete(':id')
  softDelete(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customers.softDelete(user.sub, id);
  }

  @Post('bulk')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_CSV_BYTES } }),
  )
  bulk(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file)
      throw new BadRequestException(
        'CSV file is required (field name: "file")',
      );
    return this.customers.bulkUploadCsv(user.sub, file.buffer);
  }

  /**
   * Manual jar-balance adjustment (Phase 6).
   * Body: `{ delta: integer (non-zero), reason: string }`.
   * Non-owning sellers get a 404 from the service layer.
   */
  @Post(':id/jar-balance-adjustment')
  adjustJarBalance(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustJarBalanceDto,
  ) {
    return this.customers.adjustJarBalance(
      user.sub,
      id,
      dto,
      toAuditActor(user),
    );
  }
}
