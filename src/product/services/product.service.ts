import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';

@Injectable()
export class ProductService {
  constructor(private readonly prisma: PrismaService) {}

  list(sellerId: string) {
    return this.prisma.product.findMany({
      where: { sellerId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  create(sellerId: string, dto: CreateProductDto) {
    return this.prisma.product.create({ data: { ...dto, sellerId } });
  }

  async update(sellerId: string, id: string, dto: UpdateProductDto) {
    await this.assertOwned(sellerId, id);
    return this.prisma.product.update({ where: { id }, data: dto });
  }

  async deactivate(sellerId: string, id: string) {
    await this.assertOwned(sellerId, id);
    return this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
  }

  private async assertOwned(sellerId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, sellerId },
    });
    if (!product) throw new NotFoundException('Product not found');
  }
}
