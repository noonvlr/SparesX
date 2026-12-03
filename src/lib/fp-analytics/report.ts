/**
 * Reporting readers for the admin analytics APIs (server-only). Pure helpers
 * (range parsing, CSV, change math) live in `reportRange.ts` and are re-exported.
 * The readers pull from daily rollups and fall back to
 * raw events (via `computeDayRollup`) for recent days the cron hasn't covered.
 */

import mongoose from "mongoose";
import { Product } from "@/lib/models/Product";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { AnalyticsDaily } from "@/lib/models/AnalyticsDaily";
import { AnalyticsProductDaily } from "@/lib/models/AnalyticsProductDaily";
import { AnalyticsSearchDaily } from "@/lib/models/AnalyticsSearchDaily";
import { RAW_TTL_DAYS } from "./config";
import {
  computeDayRollup,
  emptyDailyRollup,
  type DailyRollup,
  type DayRollup,
  type ProductRollup,
  type SearchRollup,
} from "./aggregate";
import { addIstDays, istDay, istDaysBetween, type DateRange } from "./time";

export * from "./reportRange";

/* ---------------------------------------------------------- live fallback */

/** Recent days (including today) that may be missing/stale in rollups. */
export const LIVE_FALLBACK_DAYS = 3;
const LIVE_CACHE_MS = 30_000;
const liveCache = new Map<string, { at: number; value: DayRollup }>();

async function liveRollup(day: string): Promise<DayRollup> {
  const hit = liveCache.get(day);
  if (hit && Date.now() - hit.at < LIVE_CACHE_MS) return hit.value;
  const value = await computeDayRollup(day);
  liveCache.set(day, { at: Date.now(), value });
  if (liveCache.size > 16) {
    const oldest = [...liveCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) liveCache.delete(oldest[0]);
  }
  return value;
}

/* ----------------------------------------------------------------- types */

export type DailyPoint = DailyRollup & {
  day: string;
  /** `rollup` = stored daily doc, `raw` = computed live from events, `none` = no data. */
  source: "rollup" | "raw" | "none";
};

export const COUNTER_FIELDS = [
  "pageViews",
  "sessions",
  "newVisitors",
  "engagedSessions",
  "productViews",
  "impressions",
  "contacts",
  "contactClicks",
  "whatsappClicks",
  "messageClicks",
  "searches",
  "zeroResultSearches",
  "registrations",
  "listings",
  "requests",
  "uniqueVisitors",
] as const;

export type CounterField = (typeof COUNTER_FIELDS)[number];
export type Totals = Record<CounterField, number>;

export type RangeRollups = {
  range: DateRange;
  series: DailyPoint[];
  totals: Totals;
  byChannel: Record<string, number>;
  byDevice: Record<string, number>;
  /** Days served from raw events (not yet in rollups). */
  liveDays: string[];
  /** Days with neither rollup nor raw data (outside retention / not aggregated). */
  missingDays: string[];
  live: Map<string, DayRollup>;
};

export function emptyTotals(): Totals {
  return Object.fromEntries(COUNTER_FIELDS.map((f) => [f, 0])) as Totals;
}

export function mergeCounts(
  into: Record<string, number>,
  from: Record<string, number> | undefined | null,
): Record<string, number> {
  for (const [k, v] of Object.entries(from ?? {})) {
    if (typeof v === "number" && Number.isFinite(v)) into[k] = (into[k] ?? 0) + v;
  }
  return into;
}

function pickCounters(src: Partial<DailyRollup> | null | undefined): DailyRollup {
  const out = emptyDailyRollup();
  if (!src) return out;
  for (const f of COUNTER_FIELDS) out[f] = Number(src[f]) || 0;
  // Rollups written before click splits existed only have `contacts`.
  out.byChannel = { ...(src.byChannel ?? {}) };
  out.byDevice = { ...(src.byDevice ?? {}) };
  return out;
}

/* --------------------------------------------------------------- readers */

/**
 * Daily series for a range. Stored rollups are authoritative except for today
 * and recent days without a rollup, which are computed live from raw events.
 */
export async function readDailyRollups(
  range: DateRange,
  now: Date = new Date(),
): Promise<RangeRollups> {
  const days = istDaysBetween(range.from, range.to);
  const docs = await AnalyticsDaily.find({ day: { $gte: range.from, $lte: range.to } }).lean();
  const stored = new Map(docs.map((d) => [d.day, d]));

  const today = istDay(now);
  const recentFrom = addIstDays(today, -(LIVE_FALLBACK_DAYS - 1));
  const liveDays = days.filter(
    (d) => d === today || (d >= recentFrom && d <= today && !stored.has(d)),
  );

  const live = new Map<string, DayRollup>();
  await Promise.all(
    liveDays.map(async (d) => {
      try {
        live.set(d, await liveRollup(d));
      } catch (e) {
        console.error("[fp-analytics/report] live rollup failed", d, e);
      }
    }),
  );

  const series: DailyPoint[] = [];
  const totals = emptyTotals();
  const byChannel: Record<string, number> = {};
  const byDevice: Record<string, number> = {};
  const missingDays: string[] = [];

  for (const day of days) {
    const liveRow = live.get(day);
    const storedRow = stored.get(day);
    let point: DailyPoint;
    if (liveRow) {
      point = { ...pickCounters(liveRow.daily), day, source: "raw" };
    } else if (storedRow) {
      point = { ...pickCounters(storedRow as unknown as DailyRollup), day, source: "rollup" };
    } else {
      point = { ...emptyDailyRollup(), day, source: "none" };
      missingDays.push(day);
    }
    series.push(point);
    for (const f of COUNTER_FIELDS) totals[f] += point[f];
    mergeCounts(byChannel, point.byChannel);
    mergeCounts(byDevice, point.byDevice);
  }

  return {
    range,
    series,
    totals,
    byChannel,
    byDevice,
    liveDays: liveDays.filter((d) => live.has(d)),
    missingDays,
    live,
  };
}

/**
 * Exact distinct visitors over a range when it fits inside raw retention;
 * otherwise null (daily uniques cannot be summed across days).
 */
export async function exactUniqueVisitors(
  range: DateRange,
  now: Date = new Date(),
): Promise<number | null> {
  const retentionStart = new Date(now.getTime() - RAW_TTL_DAYS * 24 * 60 * 60 * 1000);
  if (range.start < retentionStart) return null;
  const [row] = await AnalyticsEvent.aggregate<{ n: number }>([
    {
      $match: {
        createdAt: { $gte: range.start, $lt: range.end },
        visitorId: { $type: "string" },
      },
    },
    { $group: { _id: "$visitorId" } },
    { $count: "n" },
  ]);
  return row?.n ?? 0;
}

const PRODUCT_SUM_FIELDS = [
  "impressions",
  "views",
  "uniqueViewers",
  "contactClicks",
  "whatsappClicks",
  "messageClicks",
  "favourites",
] as const;

export type ProductTotals = ProductRollup & { contacts: number };

function toProductTotals(p: ProductRollup): ProductTotals {
  return { ...p, contacts: p.contactClicks + p.whatsappClicks + p.messageClicks };
}

const MAX_PRODUCT_ROWS = 5000;

/** Per-product sums for a range (rollups + live days). `uniqueViewers` is a sum of daily uniques. */
export async function readProductTotals(
  range: DateRange,
  live: Map<string, DayRollup> = new Map(),
): Promise<ProductTotals[]> {
  const liveDays = [...live.keys()];
  const rows = await AnalyticsProductDaily.aggregate<ProductRollup & { _id: string }>([
    { $match: { day: { $gte: range.from, $lte: range.to } } },
    ...(liveDays.length ? [{ $match: { day: { $nin: liveDays } } }] : []),
    {
      $group: {
        _id: "$productId",
        ...Object.fromEntries(PRODUCT_SUM_FIELDS.map((f) => [f, { $sum: `$${f}` }])),
      },
    },
    { $sort: { views: -1, impressions: -1 } },
    { $limit: MAX_PRODUCT_ROWS },
  ]);

  const map = new Map<string, ProductRollup>();
  for (const r of rows) {
    map.set(String(r._id), {
      productId: String(r._id),
      impressions: r.impressions,
      views: r.views,
      uniqueViewers: r.uniqueViewers,
      contactClicks: r.contactClicks,
      whatsappClicks: r.whatsappClicks,
      messageClicks: r.messageClicks,
      favourites: r.favourites,
    });
  }
  for (const day of live.values()) {
    for (const p of day.products) {
      const cur = map.get(p.productId);
      if (!cur) {
        map.set(p.productId, { ...p });
        continue;
      }
      for (const f of PRODUCT_SUM_FIELDS) cur[f] += p[f];
    }
  }
  return [...map.values()].map(toProductTotals);
}

export type SearchTotals = SearchRollup;

const MAX_SEARCH_ROWS = 5000;

export async function readSearchTotals(
  range: DateRange,
  live: Map<string, DayRollup> = new Map(),
): Promise<SearchTotals[]> {
  const liveDays = [...live.keys()];
  const rows = await AnalyticsSearchDaily.aggregate<SearchRollup & { _id: string }>([
    { $match: { day: { $gte: range.from, $lte: range.to } } },
    ...(liveDays.length ? [{ $match: { day: { $nin: liveDays } } }] : []),
    {
      $group: {
        _id: "$queryKey",
        searches: { $sum: "$searches" },
        uniqueSearchers: { $sum: "$uniqueSearchers" },
        zeroResults: { $sum: "$zeroResults" },
      },
    },
    { $sort: { searches: -1 } },
    { $limit: MAX_SEARCH_ROWS },
  ]);

  const map = new Map<string, SearchRollup>();
  for (const r of rows) {
    map.set(String(r._id), {
      queryKey: String(r._id),
      searches: r.searches,
      uniqueSearchers: r.uniqueSearchers,
      zeroResults: r.zeroResults,
    });
  }
  for (const day of live.values()) {
    for (const s of day.searches) {
      const cur = map.get(s.queryKey);
      if (!cur) map.set(s.queryKey, { ...s });
      else {
        cur.searches += s.searches;
        cur.zeroResults += s.zeroResults;
        cur.uniqueSearchers += s.uniqueSearchers;
      }
    }
  }
  return [...map.values()];
}

/** Look up product names/slugs for rollup rows (missing = deleted/sold-out cleanup). */
export async function productLabels(
  ids: string[],
): Promise<Map<string, { name: string; slug?: string }>> {
  const valid = [...new Set(ids)].filter((id) => mongoose.isValidObjectId(id));
  const out = new Map<string, { name: string; slug?: string }>();
  if (!valid.length) return out;
  const docs = await Product.find({ _id: { $in: valid } })
    .select("name slug")
    .lean();
  for (const d of docs) {
    out.set(String(d._id), { name: d.name, ...(d.slug ? { slug: d.slug } : {}) });
  }
  return out;
}

export function coverageJson(r: RangeRollups) {
  return {
    liveDays: r.liveDays,
    missingDays: r.missingDays,
    rollupDays: r.series.filter((p) => p.source === "rollup").length,
  };
}
