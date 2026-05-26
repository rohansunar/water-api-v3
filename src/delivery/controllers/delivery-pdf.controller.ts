import { Body, Controller, Post, Res } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { currentWeekSundayToSaturdayUtc } from '../../utils/date-range.util';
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
    const buf = await this.weeklyPdf.generate(user.sub, dto);

    const week = currentWeekSundayToSaturdayUtc();
    const dmy = (d: Date) =>
      `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
    const filename = `weekly-deliveries-${dmy(week.start)}-to-${dmy(week.days[6])}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(buf);
  }
}
