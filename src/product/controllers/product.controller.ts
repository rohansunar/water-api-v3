import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { CreateProductDto } from '../dto/create-product.dto';
import { DeleteProductImageDto } from '../dto/delete-product-image.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { ProductService } from '../services/product.service';

const MAX_IMAGE_COUNT = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png']);

@Controller('seller/products')
@Roles(UserRole.SELLER)
export class ProductController {
  constructor(private readonly products: ProductService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.products.list(user.sub);
  }

  @Get(':id')
  details(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.details(user.sub, id);
  }

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateProductDto) {
    return this.products.create(user.sub, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(user.sub, id, dto);
  }

  @Patch(':id/restore')
  restoreActive(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.restoreActive(user.sub, id);
  }

  @Delete(':id')
  deactivate(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.deactivate(user.sub, id);
  }

  @Post(':id/images')
  @UseInterceptors(
    FilesInterceptor('files', MAX_IMAGE_COUNT, {
      limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_IMAGE_COUNT },
    }),
  )
  uploadImages(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ) {
    if (!files?.length) {
      throw new BadRequestException(
        'At least 1 image is required (field name: "files")',
      );
    }
    if (files.length > MAX_IMAGE_COUNT) {
      throw new BadRequestException(
        `Maximum ${MAX_IMAGE_COUNT} images are allowed`,
      );
    }
    for (const file of files) {
      if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
        throw new BadRequestException('Only JPG/PNG images are allowed');
      }
      // Multer enforces this, but keep a guard for safety + testability.
      if (file.size > MAX_IMAGE_BYTES) {
        throw new BadRequestException('Each image must be <= 10MB');
      }
    }

    return this.products.uploadImages(user.sub, id, files);
  }

  @Delete(':id/images')
  deleteImage(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeleteProductImageDto,
  ) {
    return this.products.deleteImage(user.sub, id, dto.path);
  }
}
