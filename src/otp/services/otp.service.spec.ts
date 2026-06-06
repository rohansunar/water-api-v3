import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { OtpService } from './otp.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import type { WhatsAppService } from '../../whatsapp/services/whatsapp.service';

describe('OtpService', () => {
  const createMockPrisma = () => {
    const otpCode = {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
    };
    const seller = {
      findFirst: jest.fn().mockResolvedValue(null),
    };
    return { otpCode, seller } as unknown as PrismaService;
  };

  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  const createMockWhatsAppService = (): jest.Mocked<WhatsAppService> =>
    ({
      sendTextMessage: jest.fn().mockResolvedValue('mock_msg_id'),
      sendTemplateMessage: jest.fn(),
      sendMediaMessage: jest.fn(),
      validatePhoneNumber: jest.fn().mockReturnValue(true),
      formatPhoneNumber: jest.fn().mockImplementation((phone: string) => phone),
    }) as unknown as jest.Mocked<WhatsAppService>;

  describe('verify', () => {
    it('throws NO_OTP_REQUESTED when no OTP record exists', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockResolvedValue(null);
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await expect(
        sut.verify('+911234567890', 'SELLER', '123456'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws OTP_EXPIRED when OTP has expired', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockResolvedValue({
        id: 'otp1',
        attempts: 1,
        lockedAt: null,
        expiresAt: new Date(Date.now() - 6 * 60 * 1000),
        codeHash: 'hash',
      });
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await expect(
        sut.verify('+911234567890', 'SELLER', '123456'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws INVALID_OTP when code does not match', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockResolvedValue({
        id: 'otp1',
        attempts: 1,
        lockedAt: null,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        codeHash: 'wronghash',
      });
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await expect(
        sut.verify('+911234567890', 'SELLER', '654321'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('marks OTP as consumed on successful verification', async () => {
      const prisma = createMockPrisma();
      const futureDate = new Date(Date.now() + 5 * 60 * 1000);

      // Mock hash to return a known value
      // eslint-disable-next-line @typescript-eslint/unbound-method
      const hashSpy = jest
        .spyOn(OtpService.prototype as any, 'hash')
        .mockReturnValue('hash');
      (prisma.otpCode.findFirst as jest.Mock).mockResolvedValue({
        id: 'otp1',
        attempts: 1,
        lockedAt: null,
        expiresAt: futureDate,
        codeHash: 'hash',
      });
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await sut.verify('+911234567890', 'SELLER', '123456');
      expect(prisma.otpCode.update).toHaveBeenCalledWith({
        where: { id: 'otp1' },
        data: { consumedAt: expect.any(Date) },
      });

      hashSpy.mockRestore();
    });
  });

  describe('issue', () => {
    it('throws RATE_LIMITED when user is locked out', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockImplementation(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ({ where }: any) => {
          if (where?.lockedAt !== undefined) {
            return Promise.resolve({
              lockedAt: new Date(Date.now() - 1 * 60 * 1000),
            });
          }
          return Promise.resolve(null);
        },
      );
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await expect(sut.issue('+911234567890', 'SELLER')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('creates new OTP record when no existing record', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockImplementation(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ({ where }: any) => {
          if (where?.lockedAt !== undefined) {
            return Promise.resolve(null);
          }
          return Promise.resolve(null);
        },
      );
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await sut.issue('+911234567890', 'SELLER');

      expect(prisma.otpCode.create).toHaveBeenCalled();
    });

    it('updates existing OTP record when one exists', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockImplementation(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ({ where }: any) => {
          if (where?.lockedAt !== undefined) {
            return Promise.resolve(null);
          }
          return Promise.resolve({ id: 'otp1', attempts: 1, lockedAt: null });
        },
      );
      const whatsappService = createMockWhatsAppService();
      const sut = new OtpService(prisma, whatsappService);

      await sut.issue('+911234567890', 'SELLER');

      expect(prisma.otpCode.update).toHaveBeenCalled();
    });
  });
});
