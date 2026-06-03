import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { OtpService } from 'src/otp/services/otp.service';
import type { PrismaService } from 'src/prisma/services/prisma.service';

describe('OtpService', () => {
  const createMockPrisma = () => {
    const otpCode = {
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
    };
    return { otpCode } as unknown as PrismaService;
  };

  const createMockSmsService = () => ({
    sendOtp: jest.fn().mockResolvedValue(true),
    isEnabled: jest.fn().mockReturnValue(true),
  });

  describe('verify', () => {
    it('throws NO_OTP_REQUESTED when no OTP record exists', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockResolvedValue(null);
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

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
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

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
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

      await expect(
        sut.verify('+911234567890', 'SELLER', '654321'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('marks OTP as consumed on successful verification', async () => {
      const prisma = createMockPrisma();
      const futureDate = new Date(Date.now() + 5 * 60 * 1000);

      // Mock hash to return a known value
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
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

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
        ({ where }) => {
          if (where?.lockedAt !== undefined) {
            return Promise.resolve({
              lockedAt: new Date(Date.now() - 1 * 60 * 1000),
            });
          }
          return Promise.resolve(null);
        },
      );
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

      await expect(sut.issue('+911234567890', 'SELLER')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('creates new OTP record when no existing record', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockResolvedValue(null);
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

      await sut.issue('+911234567890', 'SELLER');

      expect(prisma.otpCode.create).toHaveBeenCalled();
    });

    it('updates existing OTP record when one exists', async () => {
      const prisma = createMockPrisma();
      (prisma.otpCode.findFirst as jest.Mock).mockImplementation(
        ({ where }) => {
          if (where?.lockedAt !== undefined) {
            return Promise.resolve(null);
          }
          return Promise.resolve({ id: 'otp1', attempts: 1, lockedAt: null });
        },
      );
      const smsService = createMockSmsService();
      const sut = new OtpService(prisma, smsService as any);

      await sut.issue('+911234567890', 'SELLER');

      expect(prisma.otpCode.update).toHaveBeenCalled();
    });
  });
});
