import { BadRequestException } from '@nestjs/common';

export interface DayRange {
  dayStart: Date;
  dayEndExclusive: Date;
}

export function parseDate(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException(`Invalid date: ${value}`);
  }
  return d;
}

export function dayStart(value: string): Date {
  const d = parseDate(value);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

export function dayRange(value: string): DayRange {
  const start = dayStart(value);
  const dayEndExclusive = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { dayStart: start, dayEndExclusive };
}

export function todayRange(): DayRange {
  const now = new Date();
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const dayEndExclusive = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { dayStart: start, dayEndExclusive };
}
