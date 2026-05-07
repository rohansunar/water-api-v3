import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class AdminCreateDeliveryDayAndAreaDto {
  @IsUUID()
  sellerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;
}
