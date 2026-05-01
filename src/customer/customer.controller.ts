import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/auth.types';
import { CustomerService } from './customer.service';
import { CreateCustomerDto } from './dto/create-customer.dto';

const MAX_CSV_BYTES = 5 * 1024 * 1024;

@Controller('seller/customers')
@Roles(UserRole.SELLER)
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.customers.list(user.sub);
  }

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateCustomerDto) {
    return this.customers.create(user.sub, dto);
  }

  @Post('bulk')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_CSV_BYTES } }))
  bulk(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('CSV file is required (field name: "file")');
    return this.customers.bulkUploadCsv(user.sub, file.buffer);
  }
}
