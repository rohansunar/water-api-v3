import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import type { JwtPayload } from '../../auth/auth.types';
import { toAuditActor } from '../../audit-log/audit-log.types';
import { DeliveryService } from '../services/delivery.service';
import { FinishDayBatchService } from '../services/finish-day-batch.service';
import { FinishDayPreviewService } from '../services/finish-day-preview.service';
import { CreateDeliveryDto } from '../dto/create-delivery.dto';
import { FinishDayDto } from '../dto/finish-day.dto';
import { FinishDayPreviewDto } from '../dto/finish-day-preview.dto';
import { FinishDayConfirmDto } from '../dto/finish-day-confirm.dto';
import { ListDeliveryQueryDto } from '../dto/list-delivery.dto';
import { UpdateDeliveryDto } from '../dto/update-delivery.dto';

// DeliveryController — seller-facing delivery endpoints.
// Phase 2 changes:
//   - POST /finish-day now returns 202 + batchJobId by default (async).
//   - GET /finish-day/:batchJobId polls progress.
//   - The legacy synchronous path is still reachable when env
//     SYNC_FINISH_DAY=true (rollout escape hatch).
@Controller('seller/deliveries')
@Roles(UserRole.SELLER)
export class DeliveryController {
  constructor(
    private readonly deliveries: DeliveryService,
    private readonly finishDayBatch: FinishDayBatchService,
    private readonly finishDayPreview: FinishDayPreviewService,
  ) {}

  // Dark-launch gate for the Phase 1 Preview→Confirm endpoints. When the flag
  // is off the routes behave as if they don't exist (404) so the legacy
  // POST /finish-day stays the only path until preview is proven.
  private assertPreviewEnabled() {
    if (process.env.FINISH_DAY_PREVIEW !== 'true') {
      throw new NotFoundException('Cannot POST this route');
    }
  }

  @Get()
  list(@CurrentUser() user: JwtPayload, @Query() q: ListDeliveryQueryDto) {
    return this.deliveries.list(user.sub, q);
  }

  @Post()
  record(@CurrentUser() user: JwtPayload, @Body() dto: CreateDeliveryDto) {
    return this.deliveries.record(user.sub, dto, toAuditActor(user));
  }

  // ASYNC finish-day. Returns 202 Accepted with a batchJobId the client polls.
  // WHY: per Phase 2 plan, processing 5000 customers cannot fit in one HTTP
  //      request. The work runs in a BullMQ worker; this endpoint just enqueues.
  // The `Idempotency-Key` header is preferred over `dto.idempotencyKey` — header
  // is the more RESTful convention and matches Stripe-style retry semantics.
  @Post('finish-day')
  @HttpCode(HttpStatus.ACCEPTED)
  finishDay(
    @CurrentUser() user: JwtPayload,
    @Body() dto: FinishDayDto,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    // Feature-flag escape hatch: SYNC_FINISH_DAY=true keeps the legacy path
    // available for one release in case the worker queue misbehaves.
    if (process.env.SYNC_FINISH_DAY === 'true') {
      return this.deliveries.finishDay(user.sub, dto, toAuditActor(user));
    }
    return this.finishDayBatch.enqueue(
      user.sub,
      {
        ...dto,
        idempotencyKey: idempotencyKeyHeader ?? dto.idempotencyKey,
      },
      toAuditActor(user),
    );
  }

  // Phase 1 Preview→Confirm (dark-launched behind FINISH_DAY_PREVIEW).
  // READ-ONLY: returns the planned rows + buckets + a stable previewHash.
  // No BatchJob, no enqueue.
  @Post('finish-day/preview')
  @HttpCode(HttpStatus.OK)
  previewFinishDay(
    @CurrentUser() user: JwtPayload,
    @Body() dto: FinishDayPreviewDto,
  ) {
    this.assertPreviewEnabled();
    return this.finishDayPreview.preview(user.sub, dto);
  }

  // Confirm the reviewed plan. Recomputes previewHash from the CURRENT
  // targeting set (409 PREVIEW_STALE on drift), then enqueues through the
  // SAME path as POST /finish-day with the seller's overrides persisted.
  @Post('finish-day/confirm')
  @HttpCode(HttpStatus.ACCEPTED)
  confirmFinishDay(
    @CurrentUser() user: JwtPayload,
    @Body() dto: FinishDayConfirmDto,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    this.assertPreviewEnabled();
    return this.finishDayBatch.confirm(
      user.sub,
      {
        ...dto,
        idempotencyKey: idempotencyKeyHeader ?? dto.idempotencyKey,
      },
      toAuditActor(user),
    );
  }

  // Poll batch-job progress. Returns 404 if the job isn't owned by the seller.
  @Get('finish-day/:batchJobId')
  finishDayStatus(
    @CurrentUser() user: JwtPayload,
    @Param('batchJobId', ParseUUIDPipe) batchJobId: string,
  ) {
    return this.finishDayBatch.getStatus(user.sub, batchJobId);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeliveryDto,
  ) {
    return this.deliveries.update(user.sub, id, dto, toAuditActor(user));
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.deliveries.remove(user.sub, id, toAuditActor(user));
  }
}
