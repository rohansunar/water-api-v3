import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { PrismaService } from '../../prisma/services/prisma.service';
import { CreateCustomerDto } from '../dto/create-customer.dto';
import { UpdateCustomerDto } from '../dto/update-customer.dto';

const CSV_COLUMNS = [
  'name',
  'nameLocal',
  'phone',
  'address',
  'lat',
  'lng',
  'defaultQuantity',
  'pricePerJar',
  'deliveryDayAndAreaId',
  'routeOrder',
] as const;

const PHONE_REGEX = /^\+?[1-9]\d{7,14}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RowError {
  row: number;
  reason: string;
}

@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

  async create(sellerId: string, dto: CreateCustomerDto) {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);
    return this.prisma.customer.create({
      data: { ...dto, sellerId },
    });
  }

  async list(sellerId: string) {
    return this.prisma.customer.findMany({
      where: { sellerId, isActive: true },
      orderBy: [
        { deliveryDayAndArea: { name: 'asc' } },
        { routeOrder: 'asc' },
        { name: 'asc' },
      ],
    });
  }

  async getOne(sellerId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, sellerId },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async update(sellerId: string, id: string, dto: UpdateCustomerDto) {
    await this.assertOwned(sellerId, id);
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  async softDelete(sellerId: string, id: string) {
    await this.assertOwned(sellerId, id);
    return this.prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });
  }

  private async assertOwned(sellerId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, sellerId },
    });
    if (!customer) throw new NotFoundException('Customer not found');
  }

  async bulkUploadCsv(sellerId: string, buffer: Buffer) {
    if (!buffer?.length) throw new BadRequestException('CSV file is empty');

    let records: Record<string, string>[];
    try {
      records = parse(buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      });
    } catch (err) {
      throw new BadRequestException(`Invalid CSV: ${(err as Error).message}`);
    }

    if (records.length === 0)
      throw new BadRequestException('CSV has no data rows');

    const valid: Prisma.CustomerCreateManyInput[] = [];
    const errors: RowError[] = [];

    records.forEach((raw, idx) => {
      const rowNum = idx + 2;
      const row = this.normalizeRow(raw, rowNum);
      if ('error' in row) {
        errors.push({ row: rowNum, reason: row.error });
        return;
      }
      valid.push({ ...row, sellerId });
    });

    let created = 0;
    if (valid.length > 0) {
      const result = await this.prisma.customer.createMany({ data: valid });
      created = result.count;
    }

    return {
      totalRows: records.length,
      created,
      failed: errors.length,
      errors,
    };
  }

  private async assertRiderInSeller(sellerId: string, riderId: string) {
    const rider = await this.prisma.rider.findFirst({
      where: { id: riderId, sellerId },
    });
    if (!rider)
      throw new ForbiddenException('Rider does not belong to this seller');
  }

  private normalizeRow(
    raw: Record<string, string>,
    _rowNum: number,
  ): Omit<Prisma.CustomerCreateManyInput, 'sellerId'> | { error: string } {
    const name = raw.name?.trim();
    const phone = raw.phone?.trim();

    if (!name) return { error: 'name is required' };
    if (!phone) return { error: 'phone is required' };
    if (!PHONE_REGEX.test(phone))
      return { error: 'phone must be E.164 format' };

    const data: Omit<Prisma.CustomerCreateManyInput, 'sellerId'> = {
      name,
      phone,
    };

    const nameLocal = raw.nameLocal?.trim();
    if (nameLocal) data.nameLocal = nameLocal;

    const address = raw.address?.trim();
    if (address) data.address = address;

    const lat = this.toNumber(raw.lat);
    if (lat !== undefined) {
      if (lat < -90 || lat > 90) return { error: 'lat out of range' };
      data.lat = new Prisma.Decimal(lat);
    }

    const lng = this.toNumber(raw.lng);
    if (lng !== undefined) {
      if (lng < -180 || lng > 180) return { error: 'lng out of range' };
      data.lng = new Prisma.Decimal(lng);
    }

    const defaultQuantity = this.toInt(raw.defaultQuantity);
    if (defaultQuantity !== undefined) {
      if (defaultQuantity < 0) return { error: 'defaultQuantity must be >= 0' };
      data.defaultQuantity = defaultQuantity;
    }

    const pricePerJar = this.toNumber(raw.pricePerJar);
    if (pricePerJar !== undefined) {
      if (pricePerJar < 0) return { error: 'pricePerJar must be >= 0' };
      data.pricePerJar = new Prisma.Decimal(pricePerJar);
    }

    const deliveryDayAndAreaId = raw.deliveryDayAndAreaId?.trim();
    if (deliveryDayAndAreaId) {
      if (!UUID_REGEX.test(deliveryDayAndAreaId)) {
        return { error: 'deliveryDayAndAreaId must be a UUID' };
      }
      data.deliveryDayAndAreaId = deliveryDayAndAreaId;
    }

    const routeOrder = this.toInt(raw.routeOrder);
    if (routeOrder !== undefined) {
      if (routeOrder < 0) return { error: 'routeOrder must be >= 0' };
      data.routeOrder = routeOrder;
    }

    return data;
  }

  private toNumber(v: string | undefined): number | undefined {
    if (v === undefined || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }

  private toInt(v: string | undefined): number | undefined {
    const n = this.toNumber(v);
    return n !== undefined && Number.isInteger(n) ? n : undefined;
  }
}

export const CSV_TEMPLATE_HEADERS = CSV_COLUMNS;
