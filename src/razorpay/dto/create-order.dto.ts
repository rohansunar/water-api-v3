import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsPositive, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateRazorpayOrderDto {
  @ApiProperty({
    description: 'Top-up amount in INR',
    example: 500,
    minimum: 1,
    maximum: 50000,
  })
  @IsNumber({ maxDecimalPlaces: 0 })
  @IsPositive()
  @Min(1)
  @Max(50000)
  @Type(() => Number)
  amount: number;
}
