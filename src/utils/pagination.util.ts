import { Transform, TransformFnParams } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

const toInt = ({ value }: TransformFnParams): unknown => {
  if (value === undefined || value === null || value === '') return value;
  const n = Number(value);
  return Number.isNaN(n) ? value : n;
};

export class PaginationQueryDto {
  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(0)
  skip?: number;
}

export interface PaginationOptions {
  limit?: number;
  skip?: number;
}

export interface PaginationParams {
  skip: number;
  limit: number;
}

export interface Paginated<T> {
  data: T[];
  skip: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function resolvePagination(opts: PaginationOptions): PaginationParams {
  const skip = opts.skip && opts.skip >= 0 ? Number(opts.skip) : 0;

  const requestedLimit =
    opts.limit && opts.limit > 0 ? Number(opts.limit) : DEFAULT_PAGE_SIZE;

  const limit = Math.min(requestedLimit, MAX_PAGE_SIZE);

  return {
    skip,
    limit,
  };
}

export function buildPaginated<T>(
  data: T[],
  total: number,
  opts: PaginationOptions,
): Paginated<T> {
  const skip = opts.skip && opts.skip >= 0 ? opts.skip : 0;
  const requestedLimit =
    opts.limit && opts.limit > 0 ? opts.limit : DEFAULT_PAGE_SIZE;
  const limit = Math.min(requestedLimit, MAX_PAGE_SIZE);
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
  return {
    data,
    skip,
    limit,
    total,
    totalPages,
  };
}
