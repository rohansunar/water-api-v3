import { BadRequestException } from '@nestjs/common';
import { DayRange, parseDate } from './date-range.util';

export enum Period {
  WEEK = 'week',
  MONTH = 'month',
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function utcDayStart(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function periodRange(period: Period, referenceDate?: string): DayRange {
  const ref = referenceDate ? parseDate(referenceDate) : new Date();
  const refStart = utcDayStart(ref);

  if (period === Period.WEEK) {
    const day = refStart.getUTCDay();
    const diffToMonday = (day + 6) % 7;
    const dayStart = new Date(refStart.getTime() - diffToMonday * MS_PER_DAY);
    const dayEndExclusive = new Date(dayStart.getTime() + 7 * MS_PER_DAY);
    return { dayStart, dayEndExclusive };
  }

  if (period === Period.MONTH) {
    const dayStart = new Date(
      Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1),
    );
    const dayEndExclusive = new Date(
      Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 1),
    );
    return { dayStart, dayEndExclusive };
  }

  throw new BadRequestException(`Invalid period: ${period as string}`);
}
