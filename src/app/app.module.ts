import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from '../auth/auth.module';
import { CustomerModule } from '../customer/customer.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { InvoiceModule } from '../invoice/invoice.module';
import { OtpModule } from '../otp/otp.module';
import { PaymentModule } from '../payment/payment.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductModule } from '../product/product.module';
import { ProductSaleModule } from '../product-sale/product-sale.module';
import { SellerModule } from '../seller/seller.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    OtpModule,
    SellerModule,
    CustomerModule,
    ProductModule,
    DeliveryModule,
    ProductSaleModule,
    DashboardModule,
    InvoiceModule,
    PaymentModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
