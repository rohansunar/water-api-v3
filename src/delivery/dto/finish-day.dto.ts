import {
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

// FinishDayDto — input for `POST /seller/deliveries/finish-day`.
// WHY:
//  - `idempotencyKey` lets the mobile client retry a flaky network call
//    without creating a duplicate BatchJob (UUIDv4 supplied by the app).
//  - `deliveryDate` lets the client send the BUSINESS DATE (avoids the
//    server-timezone bug — see plan's Failure #9). When omitted, server
//    uses today's UTC date for back-compat.
export class FinishDayDto {
  @IsOptional()
  @IsUUID()
  riderId?: string;

  @IsUUID()
  deliveryDayAndAreaId!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  deliveryDate?: string;

  @IsOptional()
  @IsString()
  @Length(8, 64)
  idempotencyKey?: string;
}
