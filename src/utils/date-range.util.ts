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

export interface WeekRange {
  // Inclusive start (Sunday 00:00 UTC).
  start: Date;
  // Exclusive end (next Sunday 00:00 UTC).
  endExclusive: Date;
  // The seven UTC dates (Sunday..Saturday) at 00:00 UTC.
  days: Date[];
}

/**
 * Returns the current week range in UTC, where weeks run Sunday → Saturday.
 * This keeps week slicing stable regardless of server locale/timezone.
 */
export function currentWeekSundayToSaturdayUtc(
  now: Date = new Date(),
): WeekRange {
  const todayUtcStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const dayOfWeek = todayUtcStart.getUTCDay(); // 0=Sun .. 6=Sat
  const start = new Date(todayUtcStart.getTime() - dayOfWeek * 86400000);
  const days = Array.from(
    { length: 7 },
    (_, i) => new Date(start.getTime() + i * 86400000),
  );
  const endExclusive = new Date(start.getTime() + 7 * 86400000);
  return { start, endExclusive, days };
}
