import { istDay, istLocalToUtc } from "@/lib/ads/ist";

export { istDay };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isIstDayString(value: unknown): value is string {
  if (typeof value !== "string" || !DAY_RE.test(value)) return false;
  const start = istLocalToUtc(value);
  return start !== null && istDay(start) === value;
}

/** UTC instants for an IST calendar day: `start` inclusive, `end` exclusive. */
export function istDayRange(day: string | Date): { start: Date; end: Date } {
  const key = typeof day === "string" ? day : istDay(day);
  const start = istLocalToUtc(key);
  if (!start) throw new RangeError(`Invalid IST day: ${key}`);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export function addIstDays(day: string, delta: number): string {
  const { start } = istDayRange(day);
  return istDay(new Date(start.getTime() + delta * DAY_MS));
}

/** Inclusive IST day keys, oldest first. */
export function istDaysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  for (let i = 0; i < 800 && cursor <= to; i++) {
    days.push(cursor);
    cursor = addIstDays(cursor, 1);
  }
  return days;
}

export function recentIstDays(count: number, now = new Date()): string[] {
  const to = istDay(now);
  return istDaysBetween(addIstDays(to, -(Math.max(1, count) - 1)), to);
}

export type DateRange = {
  from: string;
  to: string;
  /** Inclusive start instant (UTC). */
  start: Date;
  /** Exclusive end instant (UTC). */
  end: Date;
  days: number;
};

/**
 * Parse `from` / `to` IST day strings. Falls back to the last `defaultDays`
 * ending today, swaps reversed bounds, and clamps to `maxDays`.
 */
export function parseDateRange(
  from: string | null | undefined,
  to: string | null | undefined,
  opts: { defaultDays?: number; maxDays?: number; now?: Date } = {},
): DateRange {
  const { defaultDays = 7, maxDays = 366, now = new Date() } = opts;
  const today = istDay(now);

  let toDay = isIstDayString(to) ? to : today;
  let fromDay = isIstDayString(from)
    ? from
    : addIstDays(toDay, -(Math.max(1, defaultDays) - 1));

  if (fromDay > toDay) [fromDay, toDay] = [toDay, fromDay];

  const earliest = addIstDays(toDay, -(maxDays - 1));
  if (fromDay < earliest) fromDay = earliest;

  const days = istDaysBetween(fromDay, toDay).length;
  return {
    from: fromDay,
    to: toDay,
    start: istDayRange(fromDay).start,
    end: istDayRange(toDay).end,
    days,
  };
}

/** Previous period of equal length ending the day before `range.from`. */
export function previousRange(range: DateRange): DateRange {
  const to = addIstDays(range.from, -1);
  const from = addIstDays(to, -(range.days - 1));
  return {
    from,
    to,
    start: istDayRange(from).start,
    end: istDayRange(to).end,
    days: range.days,
  };
}
