import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/services/prisma.service';
import { DayRange, dayRange } from '../../utils/date-range.util';
import {
  buildPaginated,
  Paginated,
  resolvePagination,
} from '../../utils/pagination.util';
import { Period, periodRange } from '../../utils/period-range.util';
import { AuditEvent } from '../audit-log.types';
import { AdminListAuditLogQueryDto } from '../dto/admin-list-audit-log.dto';
import { ListAuditLogQueryDto } from '../dto/list-audit-log.dto';

type Tx = Prisma.TransactionClient | PrismaService;

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(event: AuditEvent, tx?: Tx): Promise<void> {
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: this.toData(event),
    });
  }

  async recordMany(events: AuditEvent[], tx?: Tx): Promise<void> {
    if (events.length === 0) return;
    const client = tx ?? this.prisma;
    await client.auditLog.createMany({
      data: events.map((e) => this.toData(e)),
    });
  }

  async listForSeller(
    sellerId: string,
    q: ListAuditLogQueryDto,
  ): Promise<Paginated<unknown>> {
    return this.queryPaginated({ sellerId, ...this.commonWhere(q) }, q);
  }

  async listForAdmin(
    q: AdminListAuditLogQueryDto,
  ): Promise<Paginated<unknown>> {
    const where: Prisma.AuditLogWhereInput = this.commonWhere(q);
    if (q.sellerId) where.sellerId = q.sellerId;
    return this.queryPaginated(where, q);
  }

  private async queryPaginated(
    where: Prisma.AuditLogWhereInput,
    q: ListAuditLogQueryDto,
  ): Promise<Paginated<unknown>> {
    const params = resolvePagination(q);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: params.skip,
        take: params.take,
        include: {
          seller: {
            select: { id: true, businessName: true, ownerName: true },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return buildPaginated(data, total, params);
  }

  private commonWhere(q: ListAuditLogQueryDto): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};
    if (q.entityType) where.entityType = q.entityType;
    if (q.action) where.action = q.action;
    if (q.entityId) where.entityId = q.entityId;

    const range = this.resolveDateFilter(q);
    if (range) {
      where.createdAt = { gte: range.dayStart, lt: range.dayEndExclusive };
    }
    return where;
  }

  private resolveDateFilter(q: {
    period?: Period;
    periodOf?: string;
    from?: string;
    to?: string;
  }): DayRange | null {
    if (q.period) return periodRange(q.period, q.periodOf);
    if (q.from || q.to) {
      const start = q.from ? dayRange(q.from).dayStart : new Date(0);
      const end = q.to
        ? dayRange(q.to).dayEndExclusive
        : new Date(8640000000000000);
      return { dayStart: start, dayEndExclusive: end };
    }
    return null;
  }

  private toData(event: AuditEvent): Prisma.AuditLogCreateManyInput {
    return {
      sellerId: event.sellerId,
      entityType: event.entityType,
      entityId: event.entityId,
      action: event.action,
      actorRole: event.actor.role,
      actorId: event.actor.id,
      snapshot:
        event.snapshot === undefined
          ? Prisma.JsonNull
          : (event.snapshot as Prisma.InputJsonValue),
      changes:
        event.changes === undefined
          ? Prisma.JsonNull
          : (event.changes as Prisma.InputJsonValue),
    };
  }
}
