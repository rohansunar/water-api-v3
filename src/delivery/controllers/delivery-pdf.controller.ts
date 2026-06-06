import { Body, Controller, Post, Res } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { WeeklyDeliveryPdfDto } from '../dto/weekly-delivery-pdf.dto';
import { WeeklyDeliveryPdfService } from '../services/weekly-delivery-pdf.service';

@Controller('seller/deliveries')
@Roles(UserRole.SELLER)
export class DeliveryPdfController {
  constructor(private readonly weeklyPdf: WeeklyDeliveryPdfService) {}

  @Post('weekly-pdf')
  async weeklyDeliveryPdf(
    @CurrentUser() user: JwtPayload,
    @Body() dto: WeeklyDeliveryPdfDto,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.weeklyPdf.generate(user.sub, dto);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(buffer);
  }
}
