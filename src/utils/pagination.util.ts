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
  page?: number;

  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize?: number;
}

export interface PaginationOptions {
  page?: number;
  pageSize?: number;
}

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export interface Paginated<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function resolvePagination(opts: PaginationOptions): PaginationParams {
  const page = opts.page && opts.page > 0 ? opts.page : DEFAULT_PAGE;
  const requestedSize =
    opts.pageSize && opts.pageSize > 0 ? opts.pageSize : DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(requestedSize, MAX_PAGE_SIZE);
  return {
    page,
    pageSize,
    skip: (page - 1) + pageSize,
    take: pageSize,
  };
}

export function buildPaginated<T>(
  data: T[],
  total: number,
  params: PaginationParams,
): Paginated<T> {
  const totalPages =
    params.pageSize > 0 ? Math.ceil(total / params.pageSize) : 0;
  return {
    data,
    page: params.page,
    pageSize: params.pageSize,
    total,
    totalPages,
  };
}
