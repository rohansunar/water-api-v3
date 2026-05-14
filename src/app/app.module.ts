import { Module } from '@nestjs/common';
import { AppController } from './controllers/app.controller';
import { AppService } from './services/app.service';
import { AdminModule } from '../admin/admin.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { AuthModule } from '../auth/auth.module';
import { CustomerModule } from '../customer/customer.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { DeliveryDayAndAreaModule } from '../delivery-day-and-area/delivery-day-and-area.module';
import { InvoiceModule } from '../invoice/invoice.module';
import { OtpModule } from '../otp/otp.module';
import { PaymentModule } from '../payment/payment.module';
import { PlatformFeeModule } from '../platform-fee/platform-fee.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductModule } from '../product/product.module';
import { ProductSaleModule } from '../product-sale/product-sale.module';
import { QueueModule } from '../queue/queue.module';
import { SellerModule } from '../seller/seller.module';

@Module({
  imports: [
    PrismaModule,
    // QueueModule is @Global — must be imported once at the root.
    // It provides BullMQ + Redis to any module that needs async processing
    // (currently DeliveryModule's finish-day pipeline).
    QueueModule,
    AuthModule,
    OtpModule,
    AdminModule,
    SellerModule,
    CustomerModule,
    DeliveryDayAndAreaModule,
    ProductModule,
    DeliveryModule,
    ProductSaleModule,
    DashboardModule,
    InvoiceModule,
    PaymentModule,
    PlatformFeeModule,
    AuditLogModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
