import { IsString, MinLength } from 'class-validator';

export class DeleteProductImageDto {
  @IsString()
  @MinLength(1)
  path!: string;
}

