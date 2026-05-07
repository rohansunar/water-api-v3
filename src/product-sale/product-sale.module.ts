import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { PlatformFeeModule } from '../platform-fee/platform-fee.module';
import { AdminProductSaleController } from './controllers/admin-product-sale.controller';
import { AdminProductSaleService } from './services/admin-product-sale.service';
import { ProductSaleController } from './controllers/product-sale.controller';
import { ProductSaleService } from './services/product-sale.service';

@Module({
  imports: [AuditLogModule, PlatformFeeModule],
  controllers: [ProductSaleController, AdminProductSaleController],
  providers: [ProductSaleService, AdminProductSaleService],
})
export class ProductSaleModule {}
