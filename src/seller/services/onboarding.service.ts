import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { OnboardingStep } from '../dto/onboarding.dto';

@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  async getStatus(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: {
        onboardingStep: true,
        hasCompletedOnboarding: true,
      },
    });
    if (!seller) throw new NotFoundException('Seller not found');
    return seller;
  }

  async completeStep(sellerId: string, step: OnboardingStep) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { hasCompletedOnboarding: true },
    });
    if (!seller) throw new NotFoundException('Seller not found');
    if (seller.hasCompletedOnboarding) {
      throw new BadRequestException('Onboarding already completed');
    }

    await this.prisma.seller.update({
      where: { id: sellerId },
      data: { onboardingStep: step },
    });

    return { onboardingStep: step };
  }

  async complete(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: {
        businessName: true,
        ownerName: true,
        hasCompletedOnboarding: true,
      },
    });
    if (!seller) throw new NotFoundException('Seller not found');
    if (seller.hasCompletedOnboarding) {
      throw new BadRequestException('Onboarding already completed');
    }

    if (!seller.businessName || !seller.ownerName) {
      throw new BadRequestException(
        'Profile incomplete: business name and owner name are required',
      );
    }

    const areaCount = await this.prisma.deliveryDayAndArea.count({
      where: { sellerId },
    });
    if (areaCount === 0) {
      throw new BadRequestException(
        'At least one delivery area is required to complete onboarding',
      );
    }

    await this.prisma.seller.update({
      where: { id: sellerId },
      data: {
        onboardingStep: 'COMPLETE',
        hasCompletedOnboarding: true,
      },
    });

    return { hasCompletedOnboarding: true };
  }
}
