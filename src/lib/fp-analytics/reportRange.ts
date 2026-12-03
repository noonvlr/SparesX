/**
 * Pure (DB-free) reporting helpers: date-range parsing, change math, CSV.
 * Safe to import from tests.
 */

import {
  parseDateRange,
  previousRange,
  type DateRange,
} from "./time";
/* ------------------------------------------------------------ range parse */

export const RANGE_PRESETS = ["today", "7d", "28d", "30d", "90d"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

const PRESET_DAYS: Record<RangePreset, number> = {
  today: 1,
  "7d": 7,
  "28d": 28,
  "30d": 30,
  "90d": 90,
};

export const MAX_REPORT_DAYS = 366;

export function isRangePreset(value: unknown): value is RangePreset {
  return typeof value === "string" && (RANGE_PRESETS as readonly string[]).includes(value);
}

export type ReportRange = {
  preset: RangePreset | "custom";
  range: DateRange;
  previous: DateRange;
};

/**
 * Resolve `from` / `to` (IST days) or a `preset` into the current and previous
 * periods. Explicit `from`/`to` win over `preset`; default is 7d ending today.
 */
export function resolveReportRange(
  params: { from?: string | null; to?: string | null; preset?: string | null },
  now: Date = new Date(),
): ReportRange {
  const hasCustom = Boolean(params.from || params.to);
  if (hasCustom) {
    const range = parseDateRange(params.from, params.to, {
      defaultDays: 7,
      maxDays: MAX_REPORT_DAYS,
      now,
    });
    return { preset: "custom", range, previous: previousRange(range) };
  }
  const preset: RangePreset = isRangePreset(params.preset) ? params.preset : "7d";
  const range = parseDateRange(null, null, {
    defaultDays: PRESET_DAYS[preset],
    maxDays: MAX_REPORT_DAYS,
    now,
  });
  return { preset, range, previous: previousRange(range) };
}

export function parseReportRange(
  searchParams: URLSearchParams,
  now: Date = new Date(),
): ReportRange {
  return resolveReportRange(
    {
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      preset: searchParams.get("preset"),
    },
    now,
  );
}

/** Percentage change vs previous; null when there is no baseline. */
export function pctChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function safeRatio(num: number, den: number): number | null {
  return den > 0 ? Math.round((num / den) * 10000) / 10000 : null;
}

export function parsePage(
  searchParams: URLSearchParams,
  opts: { defaultLimit?: number; maxLimit?: number } = {},
): { page: number; limit: number } {
  const { defaultLimit = 25, maxLimit = 100 } = opts;
  const page = Math.max(1, Math.floor(Number(searchParams.get("page"))) || 1);
  const limit = Math.min(
    maxLimit,
    Math.max(1, Math.floor(Number(searchParams.get("limit"))) || defaultLimit),
  );
  return { page, limit };
}

/** Escape one CSV cell (RFC 4180) and neutralise spreadsheet formulas. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Sort entries of a count map descending and return the top N. */
export function topEntries(
  map: Record<string, number>,
  limit = 10,
): Array<{ key: string; value: number; share: number | null }> {
  const total = Object.values(map).reduce((a, b) => a + b, 0);
  return Object.entries(map)
    .map(([key, value]) => ({ key, value, share: safeRatio(value, total) }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))
    .slice(0, limit);
}

/** Shape the range for JSON responses. */
export function rangeJson(r: ReportRange) {
  return {
    preset: r.preset,
    from: r.range.from,
    to: r.range.to,
    days: r.range.days,
    previous: { from: r.previous.from, to: r.previous.to },
  };
}


