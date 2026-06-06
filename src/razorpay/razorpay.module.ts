import { Module } from '@nestjs/common';
import { RazorpayService } from './services/razorpay.service';

@Module({
  providers: [RazorpayService],
  exports: [RazorpayService],
})
export class RazorpayModule {}
