import { Module } from '@nestjs/common';
import { AdminProductSaleController } from './controllers/admin-product-sale.controller';
import { AdminProductSaleService } from './services/admin-product-sale.service';
import { ProductSaleController } from './controllers/product-sale.controller';
import { ProductSaleService } from './services/product-sale.service';

@Module({
  controllers: [ProductSaleController, AdminProductSaleController],
  providers: [ProductSaleService, AdminProductSaleService],
})
export class ProductSaleModule {}
