import { Module } from '@nestjs/common';
import { AdminProductController } from './controllers/admin-product.controller';
import { AdminProductService } from './services/admin-product.service';
import { ProductController } from './controllers/product.controller';
import { ProductService } from './services/product.service';
import { ProductImageStorageService } from './services/product-image-storage.service';

@Module({
  controllers: [ProductController, AdminProductController],
  providers: [ProductService, AdminProductService, ProductImageStorageService],
})
export class ProductModule {}
