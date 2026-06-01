import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as fs from 'fs';
import PDFDocument from 'pdfkit';

export type InvoicePdfData = {
  invoiceNumber: string | null;
  customerName: string;
  customerCode: string | null;
  customerPhone: string;
  month: string;
  periodFrom: Date;
  periodTo: Date;
  dueDate: Date;
  jarsDeliveryQuantity: number;
  jarsDeliveryRate: Prisma.Decimal;
  jarsDeliveryTotal: Prisma.Decimal;
  jarsOnHoldQuantity: number;
  jarsOnHoldRate: Prisma.Decimal;
  jarsOnHoldTotal: Prisma.Decimal;
  productsSoldQty: number;
  productsSoldTotal: Prisma.Decimal;
  previousBalance: Prisma.Decimal;
  adjustments?: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  seller: SellerPdfData;
};

export type SellerPdfData = {
  businessName: string | null;
  ownerName: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  state: string | null;
  pincode: string | null;
  country: string | null;
  gstNumber: string | null;
  fssaiNumber: string | null;
  tradeLicense: string | null;
};

interface LineItemRow {
  description: string;
  quantity: string;
  unitPrice: string;
  taxes: string;
  total: string;
}

const FONT_DIR = '/usr/share/fonts/truetype/noto';

function fontPath(name: string): string | null {
  const p = `${FONT_DIR}/${name}`;
  return fs.existsSync(p) ? p : null;
}

let FONT_REGULAR: string | null = null;
let FONT_BOLD: string | null = null;

function initFonts() {
  if (FONT_REGULAR) return;
  FONT_REGULAR = fontPath('NotoSans-Regular.ttf');
  FONT_BOLD = fontPath('NotoSans-Bold.ttf');
}

function rupee(): string {
  return FONT_REGULAR ? '\u20B9' : 'Rs. ';
}

const PAGE_W = 595;
const MARGIN = 40;
const RIGHT_X = PAGE_W - MARGIN;
const USABLE_W = RIGHT_X - MARGIN;

const BLUE = '#1D4ED8';
const GRAY_50 = '#F9FAFB';
const GRAY_200 = '#E5E7EB';
const GRAY_400 = '#9CA3AF';
const GRAY_600 = '#4B5563';
const GRAY_800 = '#1F2937';
const GRAY_900 = '#111827';

const TBL = {
  sno: { x: 42, w: 28 },
  desc: { x: 75, w: 210 },
  qty: { x: 290, w: 55 },
  price: { x: 350, w: 65 },
  tax: { x: 420, w: 65 },
  total: { x: 490, w: 65 },
} as const;

const ROW_H = 18;

@Injectable()
export class InvoicePdfService {
  async generate(data: InvoicePdfData): Promise<Buffer> {
    if (!data.seller) {
      throw new Error('Seller data is required for invoice PDF generation');
    }
    return this.buildPdf(data);
  }

  private buildPdf(inv: InvoicePdfData): Promise<Buffer> {
    initFonts();

    const doc = new PDFDocument({
      size: 'A4',
      layout: 'portrait',
      margin: MARGIN,
      bufferPages: true,
    });

    if (FONT_REGULAR && FONT_BOLD) {
      doc.registerFont('Sans', FONT_REGULAR);
      doc.registerFont('Sans-Bold', FONT_BOLD);
    }

    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));

    return new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this.renderHeader(doc, inv);
      const originY = doc.y;
      this.renderCompanyInfo(doc, inv.seller, originY);
      this.renderCustomerInfo(doc, inv, originY);
      this.renderCompliance(doc, inv.seller, Math.max(doc.y, originY + 130));
      const itemsY = doc.y;
      this.renderLineItemsTable(doc, inv, itemsY);
      this.renderFooter(doc);

      doc.end();
    });
  }

  private fonts() {
    const regular = FONT_REGULAR ? 'Sans' : 'Helvetica';
    const bold = FONT_REGULAR ? 'Sans-Bold' : 'Helvetica-Bold';
    return { regular, bold };
  }

  private renderHeader(doc: PDFKit.PDFDocument, inv: InvoicePdfData) {
    const headerH = 52;
    const { bold, regular } = this.fonts();

    doc.rect(MARGIN, MARGIN - 5, USABLE_W, headerH + 5).fill(BLUE);

    const titleY = MARGIN + 4;
    const fullWidth = USABLE_W;

    doc
      .fontSize(20)
      .font(bold)
      .fillColor('#FFFFFF')
      .text('INVOICE', MARGIN, titleY, {
        width: fullWidth,
        align: 'center',
      })
      .moveDown(0.1);

    if (inv.invoiceNumber) {
      doc
        .fontSize(10)
        .font(regular)
        .fillColor('#BFDBFE')
        .text(`#${inv.invoiceNumber}`, MARGIN, doc.y, {
          width: fullWidth,
          align: 'center',
        })
        .moveDown(0.3);
    }

    doc.y = MARGIN + headerH + 10;
  }

  private renderCompanyInfo(
    doc: PDFKit.PDFDocument,
    seller: SellerPdfData,
    originY: number,
  ) {
    const leftX = MARGIN;
    const colW = 230;
    const { bold, regular } = this.fonts();

    doc
      .fontSize(8.5)
      .font(bold)
      .fillColor(GRAY_600)
      .text('COMPANY INFORMATION', leftX, originY, { width: colW });
    doc.moveDown(0.3);

    const name = seller.businessName || seller.ownerName || 'Seller';
    doc
      .fontSize(12)
      .font(bold)
      .fillColor(GRAY_900)
      .text(name, leftX, doc.y, { width: colW })
      .moveDown(0.1);

    doc.fontSize(8.5).font(regular).fillColor(GRAY_800);

    if (seller.address) {
      doc.text(seller.address, leftX, doc.y, { width: colW });
    }

    const locationParts = [seller.state, seller.country].filter(Boolean);
    if (locationParts.length > 0) {
      doc.text(locationParts.join(', '), leftX, doc.y, { width: colW });
    }

    if (seller.pincode) {
      doc.text(`Pincode: ${seller.pincode}`, leftX, doc.y, { width: colW });
    }

    doc.moveDown(0.1);
    doc.text(`Phone: ${seller.phone}`, leftX, doc.y, { width: colW });

    if (seller.email) {
      doc.text(`Email: ${seller.email}`, leftX, doc.y, { width: colW });
    }
  }

  private renderCustomerInfo(
    doc: PDFKit.PDFDocument,
    inv: InvoicePdfData,
    originY: number,
  ) {
    const fmtDate = (d: Date) =>
      d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

    const rightX = 325;
    const colW = RIGHT_X - rightX;
    const { bold, regular } = this.fonts();

    doc
      .fontSize(8.5)
      .font(bold)
      .fillColor(GRAY_600)
      .text('BILL TO', rightX, originY, { width: colW });
    doc.moveDown(0.3);

    doc
      .fontSize(12)
      .font(bold)
      .fillColor(GRAY_900)
      .text(inv.customerName, rightX, doc.y, { width: colW })
      .moveDown(0.1);

    doc.fontSize(8.5).font(regular).fillColor(GRAY_800);

    if (inv.customerCode) {
      doc.text(`Code: ${inv.customerCode}`, rightX, doc.y, { width: colW });
    }
    doc.text(`Phone: ${inv.customerPhone}`, rightX, doc.y, { width: colW });

    doc
      .text(
        `Billing Period: ${fmtDate(inv.periodFrom)} – ${fmtDate(inv.periodTo)}`,
        rightX,
        doc.y,
        { width: colW },
      )
      .moveDown(0.3);

    doc
      .fontSize(8.5)
      .font(bold)
      .fillColor('#DC2626')
      .text(`Due Date: ${fmtDate(inv.dueDate)}`, rightX, doc.y, {
        width: colW,
      })
      .moveDown(0.1);

    doc.fontSize(8.5).font(regular).fillColor(GRAY_800);
    doc.text(`Invoice Month: ${inv.month}`, rightX, doc.y, { width: colW });
  }

  private renderCompliance(
    doc: PDFKit.PDFDocument,
    seller: SellerPdfData,
    y: number,
  ) {
    const { bold, regular } = this.fonts();
    const lines: string[] = [];
    if (seller.gstNumber) lines.push(`GST: ${seller.gstNumber}`);
    if (seller.fssaiNumber) lines.push(`FSSAI: ${seller.fssaiNumber}`);
    if (seller.tradeLicense)
      lines.push(`Trade License: ${seller.tradeLicense}`);

    if (lines.length === 0) {
      doc.y = y;
      return;
    }

    doc
      .fontSize(7.5)
      .font(bold)
      .fillColor(GRAY_400)
      .text('COMPLIANCE DETAILS', MARGIN, y + 5, {
        width: USABLE_W,
      });
    doc.moveDown(0.2);

    doc.fontSize(8).font(regular).fillColor(GRAY_800);
    doc.text(lines.join('    |    '), MARGIN, doc.y, {
      width: USABLE_W,
    });
    doc.moveDown(0.3);
  }

  private renderLineItemsTable(
    doc: PDFKit.PDFDocument,
    inv: InvoicePdfData,
    startY: number,
  ) {
    const cols = TBL;
    const fmt = (d: Prisma.Decimal) => d.toFixed(2);
    const r = rupee();

    const rows: { sno: string; row: LineItemRow; shaded: boolean }[] = [];
    let serial = 0;

    serial += 1;
    rows.push({
      sno: String(serial),
      row: {
        description: 'Water Jars (Delivered)',
        quantity: String(inv.jarsDeliveryQuantity),
        unitPrice: `${r}${inv.jarsDeliveryRate.toFixed(2)}`,
        taxes: `${r}0.00`,
        total: `${r}${fmt(inv.jarsDeliveryTotal)}`,
      },
      shaded: false,
    });
    serial += 1;
    rows.push({
      sno: String(serial),
      row: {
        description: 'Sales',
        quantity: String(inv.productsSoldQty),
        unitPrice: '—',
        taxes: inv.productsSoldQty > 0 ? `${r}0.00` : '—',
        total: `${r}${fmt(inv.productsSoldTotal)}`,
      },
      shaded: false,
    });
    serial += 1;
    rows.push({
      sno: String(serial),
      row: {
        description: 'Empty Jars On Hold',
        quantity: String(inv.jarsOnHoldQuantity),
        unitPrice: `${r}${inv.jarsOnHoldRate.toFixed(2)}`,
        taxes: `${r}0.00`,
        total: `${r}${fmt(inv.jarsOnHoldTotal)}`,
      },
      shaded: false,
    });

    if (!inv.previousBalance.isZero()) {
      serial += 1;
      rows.push({
        sno: String(serial),
        row: {
          description: 'Previous Balance',
          quantity: '—',
          unitPrice: '—',
          taxes: '—',
          total: `${r}${fmt(inv.previousBalance)}`,
        },
        shaded: true,
      });
    }

    if (inv.adjustments && !inv.adjustments.isZero()) {
      serial += 1;
      rows.push({
        sno: String(serial),
        row: {
          description: 'Adjustments',
          quantity: '—',
          unitPrice: '—',
          taxes: '—',
          total: `${r}${fmt(inv.adjustments)}`,
        },
        shaded: true,
      });
    }

    doc.y = startY;
    doc.moveDown(0.3);

    if (rows.length === 0) {
      const { regular } = this.fonts();
      doc
        .fontSize(9.5)
        .font(regular)
        .fillColor(GRAY_400)
        .text('No items to bill for this period.', MARGIN, doc.y, {
          width: USABLE_W,
          align: 'center',
        });
      doc.moveDown(0.5);
    } else {
      this.drawTableHeader(doc);
      for (const row of rows) {
        this.drawRow(doc, row.sno, row.row, row.shaded);
      }
      this.drawTableBottom(doc);
    }

    doc.moveDown(0.3);

    const subtotalY = doc.y;
    doc
      .moveTo(cols.total.x - 10, subtotalY)
      .lineTo(RIGHT_X, subtotalY)
      .lineWidth(1.2)
      .stroke(GRAY_200);
    doc.moveDown(0.3);

    const { bold } = this.fonts();
    doc.fontSize(11).font(bold).fillColor(GRAY_900);

    const grandLabelY = doc.y;
    doc.text('Grand Total', cols.tax.x, grandLabelY, {
      width: cols.total.x - cols.tax.x,
      align: 'right',
    });
    doc.text(`${r}${fmt(inv.totalAmount)}`, cols.total.x, grandLabelY, {
      width: cols.total.w,
      align: 'right',
    });

    if (inv.jarsDeliveryQuantity > 0) {
      doc.moveDown(0.8);

      const { regular } = this.fonts();
      doc
        .fontSize(7.5)
        .font(regular)
        .fillColor(GRAY_600)
        .text(
          '* Return empty jars to receive credit adjustment on your next bill.',
          MARGIN,
          doc.y,
          { width: USABLE_W, align: 'left' },
        );
    }
  }

  private drawTableHeader(doc: PDFKit.PDFDocument) {
    const cols = TBL;
    const headerY = doc.y;
    const headerH = 22;
    const { bold } = this.fonts();

    doc.rect(MARGIN, headerY - 1, USABLE_W, headerH + 1).fill(BLUE);

    const textY = headerY + 3;

    doc.fontSize(9).font(bold).fillColor('#FFFFFF');

    doc.text('S.No', cols.sno.x, textY, {
      width: cols.sno.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text('Description', cols.desc.x, textY, {
      width: cols.desc.w,
      lineBreak: false,
    });
    doc.text('Qty', cols.qty.x, textY, {
      width: cols.qty.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text('Unit Price', cols.price.x, textY, {
      width: cols.price.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text('Taxes', cols.tax.x, textY, {
      width: cols.tax.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text('Total', cols.total.x, textY, {
      width: cols.total.w,
      align: 'right',
      lineBreak: false,
    });

    doc.y = headerY + headerH;
    doc.moveDown(0.2);
  }

  private drawRow(
    doc: PDFKit.PDFDocument,
    sno: string,
    row: LineItemRow,
    shaded: boolean,
  ) {
    const cols = TBL;
    const rowY = doc.y;
    const { regular } = this.fonts();

    if (shaded) {
      doc.rect(MARGIN, rowY - 1, USABLE_W, ROW_H + 1).fill(GRAY_50);
    }

    const textY = rowY + 3;

    doc.fontSize(8.5).font(regular).fillColor(GRAY_800);

    doc.text(sno, cols.sno.x, textY, {
      width: cols.sno.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text(row.description, cols.desc.x, textY, {
      width: cols.desc.w,
      lineBreak: false,
    });
    doc.text(row.quantity, cols.qty.x, textY, {
      width: cols.qty.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text(row.unitPrice, cols.price.x, textY, {
      width: cols.price.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text(row.taxes, cols.tax.x, textY, {
      width: cols.tax.w,
      align: 'center',
      lineBreak: false,
    });
    doc.text(row.total, cols.total.x, textY, {
      width: cols.total.w,
      align: 'right',
      lineBreak: false,
    });

    doc.y = rowY + ROW_H;

    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(RIGHT_X, doc.y)
      .lineWidth(0.3)
      .stroke(GRAY_200);
    doc.moveDown(0.1);
  }

  private drawTableBottom(doc: PDFKit.PDFDocument) {
    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(RIGHT_X, doc.y)
      .lineWidth(0.8)
      .stroke(GRAY_200);
    doc.moveDown(0.2);
  }

  private renderFooter(doc: PDFKit.PDFDocument) {
    const bottomMargin = 50;
    const footerY = Math.max(doc.y + 30, PAGE_W - bottomMargin);
    const { regular } = this.fonts();

    doc.y = footerY;

    doc.moveTo(MARGIN, doc.y).lineTo(RIGHT_X, doc.y).stroke(GRAY_200);
    doc.moveDown(0.5);

    doc
      .fontSize(8)
      .font(regular)
      .fillColor(GRAY_400)
      .text('This is a computer-generated invoice.', { align: 'center' })
      .moveDown(0.2);

    doc.fontSize(7).text(
      `Generated on ${new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })}`,
      { align: 'center' },
    );
  }
}
