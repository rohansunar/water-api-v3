import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/services/prisma.service';
import { currentWeekSundayToSaturdayUtc } from '../../utils/date-range.util';
import { WeeklyDeliveryPdfDto } from '../dto/weekly-delivery-pdf.dto';

interface CustomerRowSeed {
  id: string;
  customerCode: string | null;
  name: string;
  nameLocal: string | null;
  balance: Prisma.Decimal;
}

@Injectable()
export class WeeklyDeliveryPdfService {
  constructor(private readonly prisma: PrismaService) {}

  async generate(
    sellerId: string,
    dto: WeeklyDeliveryPdfDto,
    now: Date = new Date(),
  ): Promise<{ buffer: Buffer; filename: string }> {
    const week = currentWeekSundayToSaturdayUtc(now);

    const area = await this.prisma.deliveryDayAndArea.findFirst({
      where: { id: dto.deliveryDayAndAreaId, sellerId, isActive: true },
      select: { id: true, name: true },
    });
    if (!area) {
      throw new NotFoundException('Delivery day & area not found');
    }

    const customerWhere: Prisma.CustomerWhereInput = {
      sellerId,
      isActive: true,
      deliveryDayAndAreaId: dto.deliveryDayAndAreaId,
    };

    const customers = await this.prisma.customer.findMany({
      where: customerWhere,
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        customerCode: true,
        name: true,
        nameLocal: true,
        balance: true,
      },
    });

    const buffer = await this.buildPdf({
      areaName: area.name,
      weekStart: week.start,
      weekEnd: week.days[6],
      days: week.days,
      customers,
    });

    const filename = `weekly-deliveries-${this.formatDmy(week.start)}-to-${this.formatDmy(week.days[6])}.pdf`;

    return { buffer, filename };
  }

  private buildPdf(input: {
    areaName: string;
    weekStart: Date;
    weekEnd: Date;
    days: Date[];
    customers: CustomerRowSeed[];
  }): Promise<Buffer> {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'portrait',
      margin: 24,
      bufferPages: true,
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));

    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .text(input.areaName, { align: 'center' });
    const title = `Weekly Deliveries (Sun–Sat) — ${this.formatDmy(input.weekStart)} to ${this.formatDmy(input.weekEnd)}`;
    doc.fontSize(11).font('Helvetica').text(title, { align: 'center' });
    doc
      .fontSize(9)
      .fillColor('gray')
      .text(`Generated at: ${new Date().toISOString()}`, { align: 'center' })
      .fillColor('black');

    doc.moveDown(0.5);

    // Table layout (kept minimal + predictable for easy printing).
    const pageWidth =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const clamp = (n: number, min: number, max: number) =>
      Math.max(min, Math.min(max, n));
    const measureColWidth = (values: string[], min: number, max: number) => {
      const widest = values.reduce(
        (m, v) => Math.max(m, doc.widthOfString(v || '')),
        0,
      );
      return clamp(Math.ceil(widest + 10), min, max);
    };

    doc.font('Helvetica').fontSize(8);
    const codeW = measureColWidth(
      ['Code', ...input.customers.map((c) => c.customerCode ?? '')],
      50,
      110,
    );
    const nameW = measureColWidth(
      [
        'Name',
        ...input.customers.map((c) => c.name),
        ...input.customers.map((c) => c.nameLocal ?? ''),
      ],
      110,
      280,
    );
    const balanceW = measureColWidth(
      ['Balance', ...input.customers.map((c) => c.balance.toFixed(2))],
      60,
      110,
    );

    // Each day has two sub-columns (JarOut/JarIn) like the sample.
    const minDaySubW = 22;
    const fixedWInitial = codeW + nameW + balanceW;
    const minNeeded = fixedWInitial + 14 * minDaySubW;
    let adjustedCodeW = codeW;
    let adjustedNameW = nameW;

    if (minNeeded > pageWidth) {
      let overflow = minNeeded - pageWidth;
      const take = (current: number, min: number) => {
        if (overflow <= 0) return current;
        const reducible = Math.max(0, current - min);
        const delta = Math.min(reducible, overflow);
        overflow -= delta;
        return current - delta;
      };
      adjustedNameW = take(adjustedNameW, 100);
      adjustedCodeW = take(adjustedCodeW, 45);
    }

    const fixedW = adjustedCodeW + adjustedNameW + balanceW;
    const daySubW = (pageWidth - fixedW) / 14;

    const headerTopH = 22;
    const headerSubH = 16;
    const bodyRowH = 26;
    const pad = 3;
    const footerH = 12;

    const drawCell = (opts: {
      x: number;
      y: number;
      w: number;
      h: number;
      text: string;
      font?: 'Helvetica' | 'Helvetica-Bold';
      fontSize?: number;
      align?: 'left' | 'center' | 'right';
      valign?: 'top' | 'center';
      fillColor?: string;
    }) => {
      doc.rect(opts.x, opts.y, opts.w, opts.h).stroke();
      if (!opts.text) return;
      const font = opts.font ?? 'Helvetica';
      const fontSize = opts.fontSize ?? 8;
      doc.font(font).fontSize(fontSize);

      const textHeight = doc.heightOfString(opts.text, {
        width: opts.w - pad * 2,
      });
      const textY =
        opts.valign === 'center'
          ? opts.y + Math.max(pad, (opts.h - textHeight) / 2)
          : opts.y + pad;

      if (opts.fillColor) doc.fillColor(opts.fillColor);
      doc.text(opts.text, opts.x + pad, textY, {
        width: opts.w - pad * 2,
        align: opts.align ?? 'left',
        ellipsis: true,
      });
      if (opts.fillColor) doc.fillColor('black');
    };

    const drawHeader = (headerY: number) => {
      let x = doc.page.margins.left;

      // Static columns span both header rows.
      drawCell({
        x,
        y: headerY,
        w: adjustedCodeW,
        h: headerTopH + headerSubH,
        text: 'Code',
        font: 'Helvetica-Bold',
        align: 'center',
        valign: 'center',
      });
      x += adjustedCodeW;
      drawCell({
        x,
        y: headerY,
        w: adjustedNameW,
        h: headerTopH + headerSubH,
        text: 'Name',
        font: 'Helvetica-Bold',
        align: 'center',
        valign: 'center',
      });
      x += adjustedNameW;

      for (const day of input.days) {
        const groupW = daySubW * 2;
        drawCell({
          x,
          y: headerY,
          w: groupW,
          h: headerTopH,
          text: this.formatDowDmy(day),
          font: 'Helvetica-Bold',
          align: 'center',
          valign: 'center',
        });
        drawCell({
          x,
          y: headerY + headerTopH,
          w: daySubW,
          h: headerSubH,
          text: 'Out',
          font: 'Helvetica-Bold',
          align: 'center',
          valign: 'center',
        });
        drawCell({
          x: x + daySubW,
          y: headerY + headerTopH,
          w: daySubW,
          h: headerSubH,
          text: 'In',
          font: 'Helvetica-Bold',
          align: 'center',
          valign: 'center',
        });
        x += groupW;
      }

      drawCell({
        x,
        y: headerY,
        w: balanceW,
        h: headerTopH + headerSubH,
        text: 'Balance',
        font: 'Helvetica-Bold',
        align: 'center',
        valign: 'center',
      });
    };

    const startY = doc.y;
    drawHeader(startY);
    let y = startY + headerTopH + headerSubH;

    for (const c of input.customers) {
      if (y + bodyRowH > doc.page.height - doc.page.margins.bottom - footerH) {
        doc.addPage();
        y = doc.page.margins.top;
        drawHeader(y);
        y += headerTopH + headerSubH;
      }

      let x = doc.page.margins.left;

      const drawBodyCell = (
        text: string,
        w: number,
        align: 'left' | 'center' | 'right',
      ) => {
        drawCell({
          x,
          y,
          w,
          h: bodyRowH,
          text,
          font: 'Helvetica',
          align,
          valign: 'center',
        });
        x += w;
      };

      drawBodyCell(c.customerCode ?? '', adjustedCodeW, 'left');
      const nameCombined = c.nameLocal ? `${c.name}\n${c.nameLocal}` : c.name;
      drawCell({
        x,
        y,
        w: adjustedNameW,
        h: bodyRowH,
        text: nameCombined,
        font: 'Helvetica',
        align: 'left',
        valign: 'center',
      });
      x += adjustedNameW;

      for (let i = 0; i < input.days.length; i++) {
        drawBodyCell('', daySubW, 'center');
        drawBodyCell('', daySubW, 'center');
      }

      drawBodyCell(c.balance.toFixed(2), balanceW, 'right');
      y += bodyRowH;
    }

    // Page numbers (added after content using buffered pages).
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const pageNumber = i - range.start + 1;
      const footerY = doc.page.height - doc.page.margins.bottom - footerH + 2;
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('gray')
        .text(`Page ${pageNumber}`, doc.page.margins.left, footerY, {
          width: pageWidth,
          align: 'center',
        })
        .fillColor('black');
    }

    doc.end();

    return new Promise((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
  }

  private formatDmy(d: Date): string {
    const day = String(d.getUTCDate()).padStart(2, '0');
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yy = String(d.getUTCFullYear() % 100).padStart(2, '0');
    return `${day}-${m}-${yy}`;
  }

  private formatDowDmy(d: Date): string {
    const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
    return `${DOW[d.getUTCDay()]}\n${this.formatDmy(d)}`;
  }
}
