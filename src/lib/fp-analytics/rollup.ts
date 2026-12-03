/**
 * Pure (DB-free) rollup types and helpers shared by the aggregation job and
 * reporting. Safe to import from tests.
 */

import { searchQueryKey } from "./sanitize";
import { addIstDays, istDay, istDayRange } from "./time";

export const CHECKPOINT_KEY = "main";
export const DEFAULT_LIMIT_DAYS = 3;
export const MAX_LIMIT_DAYS = 90;
/** Max days recomputed per run when resuming from a cursor. */
export const CURSOR_MAX_DAYS = 31;
/** Re-read this much before the cursor to tolerate in-flight inserts. */
export const CURSOR_OVERLAP_MS = 2 * 60 * 1000;
const MAX_SEARCH_QUERIES_PER_DAY = 2_000;
/* ------------------------------------------------------------------ types */

export type DailyRollup = {
  pageViews: number;
  sessions: number;
  newVisitors: number;
  engagedSessions: number;
  productViews: number;
  impressions: number;
  contacts: number;
  contactClicks: number;
  whatsappClicks: number;
  messageClicks: number;
  searches: number;
  zeroResultSearches: number;
  registrations: number;
  listings: number;
  requests: number;
  uniqueVisitors: number;
  byChannel: Record<string, number>;
  byDevice: Record<string, number>;
};

export type ProductRollup = {
  productId: string;
  impressions: number;
  views: number;
  uniqueViewers: number;
  contactClicks: number;
  whatsappClicks: number;
  messageClicks: number;
  favourites: number;
};

export type SearchRollup = {
  queryKey: string;
  searches: number;
  uniqueSearchers: number;
  zeroResults: number;
};

export type DayRollup = {
  day: string;
  eventCount: number;
  daily: DailyRollup;
  products: ProductRollup[];
  searches: SearchRollup[];
};

/** Raw grouped search row: one per (query, type, visitor, resultCount==0). */
export type SearchRow = {
  q?: unknown;
  type: string;
  visitorId?: unknown;
  zero?: boolean;
  n: number;
};

export type AggregationSummary = {
  ok: boolean;
  skipped?: "locked";
  forced: boolean;
  since: string;
  days: string[];
  processed: string[];
  failed: Array<{ day: string; error: string }>;
  truncatedDays: string[];
  durationMs: number;
  error?: string;
};

/* ----------------------------------------------------------- pure helpers */

export function emptyDailyRollup(): DailyRollup {
  return {
    pageViews: 0,
    sessions: 0,
    newVisitors: 0,
    engagedSessions: 0,
    productViews: 0,
    impressions: 0,
    contacts: 0,
    contactClicks: 0,
    whatsappClicks: 0,
    messageClicks: 0,
    searches: 0,
    zeroResultSearches: 0,
    registrations: 0,
    listings: 0,
    requests: 0,
    uniqueVisitors: 0,
    byChannel: {},
    byDevice: {},
  };
}

/** Event-type counts → counter fields of a daily rollup. */
export function applyTypeCounts(
  daily: DailyRollup,
  counts: Record<string, number>,
): DailyRollup {
  const c = (t: string) => counts[t] ?? 0;
  daily.pageViews = c("page_view");
  daily.productViews = c("product_view");
  daily.impressions = c("product_impression");
  daily.contactClicks = c("product_contact_click");
  daily.whatsappClicks = c("product_whatsapp_click");
  daily.messageClicks = c("product_message_click");
  daily.contacts = daily.contactClicks + daily.whatsappClicks + daily.messageClicks;
  daily.registrations = c("registration_completed");
  daily.listings = c("product_listing_created");
  daily.requests = c("request_created");
  return daily;
}

/** Make a Mongo-safe map key (no dots / leading `$`). */
export function safeMapKey(value: unknown, fallback = "unknown"): string {
  if (typeof value !== "string") return fallback;
  const key = value.replace(/[.$\s]/g, "_").slice(0, 40);
  return key || fallback;
}

/**
 * Collapse raw grouped search rows into per-query rollups plus daily totals.
 * Guards against double counting when a client sends both `search_performed`
 * (resultCount 0) and `search_no_results` for the same search.
 */
export function buildSearchRollup(rows: SearchRow[]): {
  searches: number;
  zeroResults: number;
  queries: SearchRollup[];
} {
  type Acc = {
    performed: number;
    zeroPerformed: number;
    noResults: number;
    visitors: Set<string>;
  };
  const byKey = new Map<string, Acc>();
  const blank: Acc = { performed: 0, zeroPerformed: 0, noResults: 0, visitors: new Set() };

  for (const row of rows) {
    if (row.type !== "search_performed" && row.type !== "search_no_results") continue;
    const n = Number.isFinite(row.n) && row.n > 0 ? row.n : 0;
    if (!n) continue;
    const key = searchQueryKey(row.q);
    let acc: Acc;
    if (!key) acc = blank;
    else {
      acc = byKey.get(key) ?? {
        performed: 0,
        zeroPerformed: 0,
        noResults: 0,
        visitors: new Set(),
      };
      byKey.set(key, acc);
    }
    if (row.type === "search_performed") {
      acc.performed += n;
      if (row.zero === true) acc.zeroPerformed += n;
    } else {
      acc.noResults += n;
    }
    if (typeof row.visitorId === "string" && row.visitorId) acc.visitors.add(row.visitorId);
  }

  const resolve = (a: Acc) => {
    const zeroResults = Math.max(a.noResults, a.zeroPerformed);
    return { searches: Math.max(a.performed, zeroResults), zeroResults };
  };

  let searches = 0;
  let zeroResults = 0;
  const queries: SearchRollup[] = [];
  for (const [queryKey, acc] of byKey) {
    const r = resolve(acc);
    searches += r.searches;
    zeroResults += r.zeroResults;
    queries.push({
      queryKey: queryKey.slice(0, 120),
      searches: r.searches,
      zeroResults: r.zeroResults,
      uniqueSearchers: acc.visitors.size,
    });
  }
  const b = resolve(blank);
  searches += b.searches;
  zeroResults += b.zeroResults;

  queries.sort((a, b2) => b2.searches - a.searches || a.queryKey.localeCompare(b2.queryKey));
  return { searches, zeroResults, queries: queries.slice(0, MAX_SEARCH_QUERIES_PER_DAY) };
}

export type AggregationWindow = {
  since: Date;
  sinceDay: string;
  maxDays: number;
  forced: boolean;
};

/**
 * Decide which instants to scan. An explicit `limitDays` forces a backfill of
 * that many IST days (ending today) regardless of the cursor; otherwise resume
 * from the cursor, or the last 3 days when there is none.
 */
export function resolveAggregationWindow(opts: {
  cursorAt?: Date | null;
  limitDays?: number;
  now?: Date;
}): AggregationWindow {
  const now = opts.now ?? new Date();
  const explicit =
    typeof opts.limitDays === "number" && Number.isFinite(opts.limitDays)
      ? Math.min(MAX_LIMIT_DAYS, Math.max(1, Math.floor(opts.limitDays)))
      : undefined;
  const cursorAt =
    opts.cursorAt instanceof Date && !Number.isNaN(opts.cursorAt.getTime())
      ? opts.cursorAt
      : undefined;

  if (explicit === undefined && cursorAt) {
    const since = new Date(cursorAt.getTime() - CURSOR_OVERLAP_MS);
    return { since, sinceDay: istDay(since), maxDays: CURSOR_MAX_DAYS, forced: false };
  }
  const n = explicit ?? DEFAULT_LIMIT_DAYS;
  const sinceDay = addIstDays(istDay(now), -(n - 1));
  return {
    since: istDayRange(sinceDay).start,
    sinceDay,
    maxDays: n,
    forced: explicit !== undefined,
  };
}

/** Keep the most recent `max` days (input oldest → newest). */
export function capDays(days: string[], max: number): { kept: string[]; dropped: string[] } {
  if (days.length <= max) return { kept: days, dropped: [] };
  return { kept: days.slice(days.length - max), dropped: days.slice(0, days.length - max) };
}


