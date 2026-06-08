import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InvoiceService } from './invoice.service';
import { InvoiceStorageService } from './invoice-storage.service';
import { InvoicePdfService } from './invoice-pdf.service';
import { WhatsAppNotificationService } from '../../whatsapp/services/whatsapp-notification.service';
import type { PrismaService } from '../../prisma/services/prisma.service';

function getDueDate(month: string): Date {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) throw new BadRequestException(`Invalid month: ${month}`);
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  return new Date(Date.UTC(year, monthIdx + 1, 10));
}

describe('InvoiceService Queries', () => {
  const makeSut = () => {
    const prisma = {
      invoice: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      customer: {
        findFirst: jest.fn().mockResolvedValue({ id: 'c1' }),
      },
      delivery: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      sale: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    const invoiceStorage = {
      getPublicUrl: jest.fn().mockReturnValue(null),
      uploadInvoicePdf: jest.fn().mockResolvedValue(''),
    } as unknown as InvoiceStorageService;

    const invoicePdf = {
      generate: jest.fn().mockResolvedValue(Buffer.from('')),
    } as unknown as InvoicePdfService;

    const whatsappNotification = {
      sendInvoiceNotification: jest.fn(),
      sendDeliveryNotification: jest.fn(),
      sendSaleNotification: jest.fn(),
    } as unknown as WhatsAppNotificationService;

    return {
      sut: new InvoiceService(
        prisma,
        invoiceStorage,
        invoicePdf,
        whatsappNotification,
      ),
      prisma,
      invoicePdf,
    };
  };

  describe('getDueDate utility', () => {
    it('returns 10th of the month following the invoice month', () => {
      expect(getDueDate('2026-05')).toEqual(
        new Date('2026-06-10T00:00:00.000Z'),
      );
      expect(getDueDate('2026-12')).toEqual(
        new Date('2027-01-10T00:00:00.000Z'),
      );
      expect(getDueDate('2026-01')).toEqual(
        new Date('2026-02-10T00:00:00.000Z'),
      );
    });

    it('throws BadRequestException for invalid month format', () => {
      expect(() => getDueDate('abcd')).toThrow(BadRequestException);
      expect(() => getDueDate('2026-1')).toThrow(BadRequestException);
    });
  });

  describe('list', () => {
    it('returns a list of invoices', async () => {
      const { sut, prisma } = makeSut();
      const mockInvoices = [
        { id: 'inv1', month: '2026-05', totalAmount: new Prisma.Decimal(100) },
      ];
      (prisma.invoice.findMany as jest.Mock).mockResolvedValue(mockInvoices);

      const result = await sut.list('s1', {});
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('inv1');
      expect(result[0].pdfUrl).toBeNull();
      expect(prisma.invoice.findMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('getForCustomer', () => {
    it('throws NotFoundException if customer is not found or owned by seller', async () => {
      const { sut, prisma } = makeSut();
      (prisma.customer.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(sut.getForCustomer('s1', 'c1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns invoices for the last 12 months when customer exists', async () => {
      const { sut, prisma } = makeSut();
      const mockInvoices = [
        {
          id: 'inv1',
          month: '2026-05',
          totalAmount: new Prisma.Decimal(100),
          payments: [],
        },
      ];
      (prisma.customer.findFirst as jest.Mock).mockResolvedValue({ id: 'c1' });
      (prisma.invoice.findMany as jest.Mock).mockResolvedValue(mockInvoices);

      const result = await sut.getForCustomer('s1', 'c1');
      expect(result).toEqual(mockInvoices);
      expect(prisma.invoice.findMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('getOne', () => {
    it('throws NotFoundException if invoice is not found', async () => {
      const { sut, prisma } = makeSut();
      (prisma.invoice.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(sut.getOne('s1', 'inv1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns enriched invoice when found', async () => {
      const { sut, prisma } = makeSut();
      const mockInvoice = {
        id: 'inv1',
        customerId: 'c1',
        month: '2026-05',
        totalAmount: new Prisma.Decimal(250),
        payments: [{ amount: new Prisma.Decimal(50) }],
      };
      (prisma.invoice.findFirst as jest.Mock).mockResolvedValue(mockInvoice);
      (prisma.delivery.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.sale.findMany as jest.Mock).mockResolvedValue([]);

      const result = await sut.getOne('s1', 'inv1');
      expect(result.id).toBe('inv1');
      expect(result.paidTotal).toBe('50.00');
      expect(result.outstanding).toBe('200.00');
      expect(result.lineItems).toEqual({ deliveries: [], sales: [] });
    });
  });
});
