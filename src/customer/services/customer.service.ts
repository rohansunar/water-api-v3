import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, AuditEntityType, Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { AuditLogService } from '../../audit-log/services/audit-log.service';
import type { AuditActor } from '../../audit-log/audit-log.types';
import { PrismaService } from '../../prisma/services/prisma.service';
import { resolvePagination } from '../../utils/pagination.util';
import {
  customerCodeConflictReason,
  translateCustomerCodeConflict,
} from '../customer.errors';
import { AdjustJarBalanceDto } from '../dto/adjust-jar-balance.dto';
import { CreateCustomerDto } from '../dto/create-customer.dto';
import { ListCustomerQueryDto } from '../dto/list-customer.dto';
import { UpdateCustomerDto } from '../dto/update-customer.dto';
import { UpdateCustomerGeopointDto } from '../dto/update-customer-geopoint.dto';
import {
  CUSTOMER_CODE_REGEX,
  allocateCustomerCode,
} from './customer-code.util';

const CSV_COLUMNS = [
  'name',
  'nameLocal',
  'phone',
  'address',
  'lat',
  'lng',
  'defaultQuantity',
  'pricePerJar',
  'area',
  'routeOrder',
  'customerCode',
] as const;

const PHONE_REGEX = /^\+?[1-9]\d{7,14}$/;

export interface RowError {
  row: number;
  reason: string;
}

/**
 * Internal representation of a parsed CSV row before area resolution.
 */
type ParsedRow = {
  rowNum: number;
  data: Omit<
    Prisma.CustomerCreateManyInput,
    'sellerId' | 'deliveryDayAndAreaId'
  >;
  lat?: number;
  lng?: number;
  areaName?: string | null;
};

@Injectable()
export class CustomerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  private async resolveAreaIdByName(
    sellerId: string,
    areaName: string | undefined,
  ): Promise<string | null> {
    if (!areaName?.trim()) return null;
    const area = await this.prisma.deliveryDayAndArea.findFirst({
      where: { sellerId, name: areaName.trim(), isActive: true },
      select: { id: true },
    });
    return area?.id ?? null;
  }

  async updateGeopointForRider(
    riderId: string,
    customerId: string,
    dto: UpdateCustomerGeopointDto,
  ) {
    const updated = await this.prisma.$executeRaw`
      UPDATE "Customer"
      SET "geopoint" = ST_SetSRID(ST_MakePoint(${dto.lng}, ${dto.lat}), 4326)::geography
      WHERE "id" = ${customerId} AND "riderId" = ${riderId}
    `;

    if (!updated) throw new NotFoundException('Customer not found');

    return { id: customerId, lat: dto.lat, lng: dto.lng };
  }

  async create(sellerId: string, dto: CreateCustomerDto) {
    if (dto.riderId) await this.assertRiderInSeller(sellerId, dto.riderId);

    // Empty/whitespace manual code is treated as "not provided" so the
    // auto-gen path can still fire (locked decision 5).
    const manualCode = dto.customerCode?.trim() || null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const customerCode =
          manualCode ??
          (dto.deliveryDayAndAreaId
            ? await allocateCustomerCode(tx, dto.deliveryDayAndAreaId)
            : null);

        return tx.customer.create({
          data: { ...dto, customerCode, sellerId },
        });
      });
    } catch (err) {
      throw translateCustomerCodeConflict(err);
    }
  }

  async list(sellerId: string, query: ListCustomerQueryDto = {}) {
    const params = resolvePagination({ limit: query.limit, skip: query.skip });

    const where: Prisma.CustomerWhereInput = {
      sellerId,
      isActive: query.isActive ?? true,
    };

    if (query.deliveryDayAndAreaId) {
      where.deliveryDayAndAreaId = query.deliveryDayAndAreaId;
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { nameLocal: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { customerCode: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: params.skip,
        take: params.limit,
        select: {
          id: true,
          sellerId: true,
          customerCode: true,
          name: true,
          nameLocal: true,
          phone: true,
          defaultQuantity: true,
          pricePerJar: true,
          jarBalance: true,
          balance: true,
          createdAt: true,
          deliveryDayAndArea: { select: { name: true } },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      data: data.map((c) => ({
        id: c.id,
        sellerId: c.sellerId,
        customerCode: c.customerCode,
        name: c.name,
        nameLocal: c.nameLocal,
        phone: c.phone,
        defaultQuantity: c.defaultQuantity,
        pricePerJar: c.pricePerJar,
        jarBalance: c.jarBalance,
        balance: c.balance,
        createdAt: c.createdAt,
        deliveryDayAndAreaName: c.deliveryDayAndArea?.name ?? null,
      })),
      // Preserve response shape: `skip` remains the requested page number.
      skip: query.skip && query.skip > 0 ? query.skip : 0,
      limit: params.limit,
      total,
      hasMore: params.skip + data.length < total,
    };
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
    try {
      return await this.prisma.customer.update({ where: { id }, data: dto });
    } catch (err) {
      throw translateCustomerCodeConflict(err);
    }
  }

  async softDelete(sellerId: string, id: string) {
    await this.assertOwned(sellerId, id);
    return this.prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /**
   * Manual `Customer.jarBalance` correction (Phase 6 of
   * docs/jar-balance-implementation-phases.plan.md).
   *
   * Normal balance moves go through delivery writes (Phase 2/3) and full
   * invoice settlement (Phase 5). This method is the escape hatch for
   * out-of-band corrections — pre-rollout backfills, fixing balances that
   * were corrupted before billing, etc.
   *
   * Contract:
   *  - Ownership check via `assertOwned` returns 404 for non-owning sellers
   *    (silent rejection, per plan §6.3).
   *  - The increment and the audit log row commit in the SAME transaction
   *    so we can never end up with a moved balance and no audit trail.
   *  - Snapshot stores `{ before, delta, after, reason }` — enough for a
   *    reviewer to reconstruct what happened without joining any other table.
   *  - Resulting balance is allowed to be negative ("we owe customer credit",
   *    per the source plan); we do not clamp.
   */
  async adjustJarBalance(
    sellerId: string,
    customerId: string,
    dto: AdjustJarBalanceDto,
    actor: AuditActor,
  ): Promise<{ before: number; after: number; delta: number; reason: string }> {
    // DTO validation enforces `reason` is non-empty + length-capped. We trim
    // here as defence-in-depth so the persisted audit row never carries
    // surrounding whitespace.
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('reason is required');
    }

    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, sellerId },
      select: { id: true, jarBalance: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const before = customer.jarBalance;
    const after = before + dto.delta;

    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customerId },
        data: { jarBalance: { increment: dto.delta } },
      });
      await this.auditLog.record(
        {
          sellerId,
          entityType: AuditEntityType.CUSTOMER,
          entityId: customerId,
          action: AuditAction.UPDATED,
          actor,
          snapshot: { before, delta: dto.delta, after, reason },
        },
        tx,
      );
    });

    return { before, after, delta: dto.delta, reason };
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

    const parsedRows: ParsedRow[] = [];
    const errors: RowError[] = [];

    records.forEach((raw, idx) => {
      const rowNum = idx + 2;
      const row = this.normalizeRow(raw, rowNum);
      if ('error' in row) {
        errors.push({ row: rowNum, reason: row.error });
        return;
      }
      parsedRows.push({
        rowNum,
        data: row.data,
        lat: row.lat,
        lng: row.lng,
        areaName: raw.area?.trim() || null,
      });
    });

    // Per-row mini-transactions instead of one big tx: a P2002 from a
    // duplicate customerCode aborts the connection's tx state in
    // Postgres, so a shared tx would kill every subsequent row. Each
    // row still gets its own atomic { allocate seq + create customer }
    // pair, which is the only invariant that matters here.
    let created = 0;
    for (const { rowNum, data, lat, lng, areaName } of parsedRows) {
      try {
        const areaId =
          areaName !== null
            ? await this.resolveAreaIdByName(sellerId, areaName)
            : null;

        if (areaName !== null && areaId === null) {
          errors.push({
            row: rowNum,
            reason: `Area "${areaName}" not found for this seller`,
          });
          continue;
        }

        await this.prisma.$transaction(async (tx) => {
          const customerCode =
            data.customerCode ??
            (areaId ? await allocateCustomerCode(tx, areaId) : null);
          const customer = await tx.customer.create({
            data: {
              ...data,
              customerCode,
              sellerId,
              deliveryDayAndAreaId: areaId,
            },
          });

          if (lat !== undefined && lng !== undefined) {
            await tx.$executeRaw`
              UPDATE "Customer"
              SET "geopoint" = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
              WHERE "id" = ${customer.id}
            `;
          }
        });
        created++;
      } catch (err) {
        errors.push({ row: rowNum, reason: customerCodeConflictReason(err) });
      }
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
  ):
    | {
        data: Omit<Prisma.CustomerCreateManyInput, 'sellerId'>;
        lat?: number;
        lng?: number;
      }
    | { error: string } {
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
    if (lat !== undefined && (lat < -90 || lat > 90))
      return { error: 'lat out of range' };

    const lng = this.toNumber(raw.lng);
    if (lng !== undefined && (lng < -180 || lng > 180))
      return { error: 'lng out of range' };

    if ((lat === undefined) !== (lng === undefined)) {
      return { error: 'lat and lng must both be provided' };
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

    const area = raw.area?.trim();
    if (area) {
      // Area name validation - will be resolved to UUID later in bulkUploadCsv
      if (area.length > 100) {
        return { error: 'area name is too long (max 100 characters)' };
      }
    }

    const routeOrder = this.toInt(raw.routeOrder);
    if (routeOrder !== undefined) {
      if (routeOrder < 0) return { error: 'routeOrder must be >= 0' };
      data.routeOrder = routeOrder;
    }

    const customerCode = raw.customerCode?.trim();
    if (customerCode) {
      if (!CUSTOMER_CODE_REGEX.test(customerCode)) {
        return { error: 'customerCode must match ^[A-Za-z0-9-]{1,32}$' };
      }
      data.customerCode = customerCode;
    }

    return { data, lat, lng };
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
