/**
 * First-party analytics aggregation (server-only).
 *
 * Recomputes IST-day rollups (AnalyticsDaily / ProductDaily / SearchDaily) from
 * raw AnalyticsEvent rows. Days are bucketed by `createdAt` (server receive
 * time: authoritative, indexed and the TTL/cursor field) using UTC bounds from
 * `istDayRange`. Every run fully replaces the computed fields of a day, so it is
 * idempotent and safe to repeat or overlap with previous windows.
 */

import type { PipelineStage } from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { AnalyticsDaily } from "@/lib/models/AnalyticsDaily";
import { AnalyticsProductDaily } from "@/lib/models/AnalyticsProductDaily";
import { AnalyticsSearchDaily } from "@/lib/models/AnalyticsSearchDaily";
import { AnalyticsCheckpoint } from "@/lib/models/AnalyticsCheckpoint";
import { istDay, istDayRange, istDaysBetween } from "./time";
import {
  CHECKPOINT_KEY,
  applyTypeCounts,
  buildSearchRollup,
  capDays,
  emptyDailyRollup,
  resolveAggregationWindow,
  safeMapKey,
  type AggregationSummary,
  type DayRollup,
  type ProductRollup,
} from "./rollup";

export * from "./rollup";

const LOCK_MS = 10 * 60 * 1000;
const MAX_SEARCH_ROWS = 50_000;
const BULK_CHUNK = 500;

/* ------------------------------------------------------- raw computation */

function sumIf(type: string, extra?: unknown) {
  const cond = extra
    ? { $and: [{ $eq: ["$type", type] }, extra] }
    : { $eq: ["$type", type] };
  return { $sum: { $cond: [cond, 1, 0] } };
}

type Range = { start: Date; end: Date };

function created(range: Range) {
  return { createdAt: { $gte: range.start, $lt: range.end } };
}

async function typeCounts(range: Range): Promise<Record<string, number>> {
  const rows = await AnalyticsEvent.aggregate<{ _id: string; n: number }>([
    { $match: created(range) },
    { $group: { _id: "$type", n: { $sum: 1 } } },
  ]);
  const out: Record<string, number> = {};
  for (const r of rows) out[r._id] = r.n;
  return out;
}

async function sessionStats(range: Range): Promise<{
  sessions: number;
  engaged: number;
  newVisitors: number;
  byChannel: Record<string, number>;
  byDevice: Record<string, number>;
}> {
  const pipeline: PipelineStage[] = [
    { $match: { ...created(range), sessionId: { $type: "string" } } },
    {
      $group: {
        _id: "$sessionId",
        pv: sumIf("page_view"),
        ss: sumIf("session_start"),
        eng: sumIf("engaged_session"),
        prod: sumIf("product_view"),
        isNew: {
          $max: {
            $cond: [
              {
                $and: [
                  { $eq: ["$type", "session_start"] },
                  { $eq: ["$meta.isNewVisitor", true] },
                ],
              },
              1,
              0,
            ],
          },
        },
        startChannel: {
          $max: { $cond: [{ $eq: ["$type", "session_start"] }, "$channel", null] },
        },
        anyChannel: { $max: "$channel" },
        device: { $max: "$device" },
      },
    },
    { $match: { $expr: { $or: [{ $gt: ["$pv", 0] }, { $gt: ["$ss", 0] }] } } },
    {
      $project: {
        isNew: 1,
        engaged: {
          $cond: [
            { $or: [{ $gt: ["$eng", 0] }, { $gte: ["$pv", 2] }, { $gte: ["$prod", 1] }] },
            1,
            0,
          ],
        },
        channel: { $ifNull: ["$startChannel", "$anyChannel"] },
        device: 1,
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              sessions: { $sum: 1 },
              engaged: { $sum: "$engaged" },
              newVisitors: { $sum: "$isNew" },
            },
          },
        ],
        channels: [{ $group: { _id: { $ifNull: ["$channel", "unknown"] }, n: { $sum: 1 } } }],
        devices: [{ $group: { _id: { $ifNull: ["$device", "unknown"] }, n: { $sum: 1 } } }],
      },
    },
  ];

  const [res] = await AnalyticsEvent.aggregate<{
    totals: Array<{ sessions: number; engaged: number; newVisitors: number }>;
    channels: Array<{ _id: string; n: number }>;
    devices: Array<{ _id: string; n: number }>;
  }>(pipeline);

  const toMap = (rows: Array<{ _id: string; n: number }> = []) => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const k = safeMapKey(r._id);
      out[k] = (out[k] ?? 0) + r.n;
    }
    return out;
  };
  const t = res?.totals?.[0];
  return {
    sessions: t?.sessions ?? 0,
    engaged: t?.engaged ?? 0,
    newVisitors: t?.newVisitors ?? 0,
    byChannel: toMap(res?.channels),
    byDevice: toMap(res?.devices),
  };
}

async function distinctVisitors(range: Range): Promise<number> {
  const [row] = await AnalyticsEvent.aggregate<{ n: number }>([
    { $match: { ...created(range), visitorId: { $type: "string" } } },
    { $group: { _id: "$visitorId" } },
    { $count: "n" },
  ]);
  return row?.n ?? 0;
}

const PRODUCT_TYPES = [
  "product_impression",
  "product_view",
  "product_contact_click",
  "product_whatsapp_click",
  "product_message_click",
  "product_favourite",
];

async function productRollups(range: Range): Promise<ProductRollup[]> {
  const rows = await AnalyticsEvent.aggregate<ProductRollup & { _id: string }>([
    {
      $match: {
        ...created(range),
        type: { $in: PRODUCT_TYPES },
        entityId: { $type: "string" },
      },
    },
    {
      $group: {
        _id: { p: "$entityId", v: "$visitorId" },
        imp: sumIf("product_impression"),
        view: sumIf("product_view"),
        contact: sumIf("product_contact_click"),
        wa: sumIf("product_whatsapp_click"),
        msg: sumIf("product_message_click"),
        fav: sumIf("product_favourite"),
      },
    },
    {
      $group: {
        _id: "$_id.p",
        impressions: { $sum: "$imp" },
        views: { $sum: "$view" },
        uniqueViewers: {
          $sum: {
            $cond: [
              { $and: [{ $gt: ["$view", 0] }, { $eq: [{ $type: "$_id.v" }, "string"] }] },
              1,
              0,
            ],
          },
        },
        contactClicks: { $sum: "$contact" },
        whatsappClicks: { $sum: "$wa" },
        messageClicks: { $sum: "$msg" },
        favourites: { $sum: "$fav" },
      },
    },
  ]);
  return rows
    .filter((r) => typeof r._id === "string" && r._id)
    .map((r) => ({
      productId: String(r._id).slice(0, 64),
      impressions: r.impressions,
      views: r.views,
      uniqueViewers: r.uniqueViewers,
      contactClicks: r.contactClicks,
      whatsappClicks: r.whatsappClicks,
      messageClicks: r.messageClicks,
      favourites: r.favourites,
    }));
}

async function searchRollups(range: Range): Promise<ReturnType<typeof buildSearchRollup>> {
  const rows = await AnalyticsEvent.aggregate<{
    _id: { q?: unknown; t: string; v?: unknown; z?: boolean };
    n: number;
  }>([
    {
      $match: { ...created(range), type: { $in: ["search_performed", "search_no_results"] } },
    },
    {
      $group: {
        _id: {
          q: "$meta.q",
          t: "$type",
          v: "$visitorId",
          z: { $eq: ["$meta.resultCount", 0] },
        },
        n: { $sum: 1 },
      },
    },
    { $limit: MAX_SEARCH_ROWS },
  ]);
  return buildSearchRollup(
    rows.map((r) => ({
      q: r._id.q,
      type: r._id.t,
      visitorId: r._id.v,
      zero: r._id.z === true,
      n: r.n,
    })),
  );
}

/**
 * Compute a full day rollup from raw events without writing anything. Used by
 * the aggregation job and by reporting as a live fallback for recent days.
 */
export async function computeDayRollup(day: string): Promise<DayRollup> {
  const range = istDayRange(day);
  const [counts, sessions, uniqueVisitors, products, search] = await Promise.all([
    typeCounts(range),
    sessionStats(range),
    distinctVisitors(range),
    productRollups(range),
    searchRollups(range),
  ]);

  const daily = applyTypeCounts(emptyDailyRollup(), counts);
  daily.sessions = sessions.sessions;
  daily.engagedSessions = sessions.engaged;
  daily.newVisitors = sessions.newVisitors;
  daily.byChannel = sessions.byChannel;
  daily.byDevice = sessions.byDevice;
  daily.uniqueVisitors = uniqueVisitors;
  daily.searches = search.searches;
  daily.zeroResultSearches = search.zeroResults;

  const eventCount = Object.values(counts).reduce((a, b) => a + b, 0);
  return { day, eventCount, daily, products, searches: search.queries };
}

/* ----------------------------------------------------------- persistence */

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Delete keys stored for `day` that the fresh recompute no longer produced. */
async function removeStale(
  existing: string[],
  keep: Set<string>,
  remove: (keys: string[]) => Promise<unknown>,
) {
  const stale = existing.filter((k) => !keep.has(k));
  for (const part of chunk(stale, BULK_CHUNK)) await remove(part);
}

/** Replace the computed fields of one day (idempotent). */
export async function writeDayRollup(rollup: DayRollup): Promise<void> {
  const { day, daily, products, searches } = rollup;

  await AnalyticsDaily.updateOne(
    { day },
    { $set: { ...daily, day } },
    { upsert: true },
  );

  for (const part of chunk(products, BULK_CHUNK)) {
    await AnalyticsProductDaily.bulkWrite(
      part.map((p) => ({
        updateOne: {
          filter: { day, productId: p.productId },
          update: { $set: { ...p, day } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }
  await removeStale(
    await AnalyticsProductDaily.distinct("productId", { day }),
    new Set(products.map((p) => p.productId)),
    (keys) => AnalyticsProductDaily.deleteMany({ day, productId: { $in: keys } }),
  );

  for (const part of chunk(searches, BULK_CHUNK)) {
    await AnalyticsSearchDaily.bulkWrite(
      part.map((s) => ({
        updateOne: {
          filter: { day, queryKey: s.queryKey },
          update: { $set: { ...s, day } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }
  await removeStale(
    await AnalyticsSearchDaily.distinct("queryKey", { day }),
    new Set(searches.map((s) => s.queryKey)),
    (keys) => AnalyticsSearchDaily.deleteMany({ day, queryKey: { $in: keys } }),
  );
}

function errMessage(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 300);
}

/* -------------------------------------------------------------- the job */

/**
 * Run the aggregation job. Never throws; inspect `ok` / `failed` on the result.
 */
export async function runAnalyticsAggregation(
  opts: { limitDays?: number } = {},
): Promise<AggregationSummary> {
  const startedAt = new Date();
  const base: AggregationSummary = {
    ok: false,
    forced: false,
    since: "",
    days: [],
    processed: [],
    failed: [],
    truncatedDays: [],
    durationMs: 0,
  };
  const finish = (s: AggregationSummary): AggregationSummary => ({
    ...s,
    durationMs: Date.now() - startedAt.getTime(),
  });

  let locked = false;
  try {
    await connectDB();

    // Acquire an overlap lock (also creates the checkpoint on first run).
    let checkpoint;
    try {
      checkpoint = await AnalyticsCheckpoint.findOneAndUpdate(
        {
          key: CHECKPOINT_KEY,
          $or: [
            { runningUntil: { $exists: false } },
            { runningUntil: null },
            { runningUntil: { $lt: startedAt } },
          ],
        },
        { $set: { runningUntil: new Date(startedAt.getTime() + LOCK_MS) } },
        { upsert: true, new: true },
      ).lean();
    } catch (e) {
      if ((e as { code?: number })?.code === 11000) {
        return finish({ ...base, skipped: "locked", error: "Aggregation already running" });
      }
      throw e;
    }
    locked = true;

    const window = resolveAggregationWindow({
      cursorAt: checkpoint?.cursor?.createdAt ?? null,
      limitDays: opts.limitDays,
      now: startedAt,
    });
    base.forced = window.forced;
    base.since = window.since.toISOString();

    // Candidate IST days (oldest → newest) that actually have raw events.
    const candidates = istDaysBetween(window.sinceDay, istDay(startedAt));
    const withEvents: string[] = [];
    for (const day of candidates) {
      const { start, end } = istDayRange(day);
      const lo = window.since > start ? window.since : start;
      const hit = await AnalyticsEvent.exists({ createdAt: { $gte: lo, $lt: end } });
      if (hit) withEvents.push(day);
    }
    const { kept, dropped } = capDays(withEvents, window.maxDays);
    base.days = kept;
    base.truncatedDays = dropped;

    for (const day of kept) {
      try {
        const rollup = await computeDayRollup(day);
        await writeDayRollup(rollup);
        base.processed.push(day);
      } catch (e) {
        base.failed.push({ day, error: errMessage(e) });
      }
    }

    const ok = base.failed.length === 0;
    const now = new Date();
    const existingCursor = checkpoint?.cursor?.createdAt;
    // A forced backfill must not move an existing cursor (days between the old
    // cursor and the backfill window may still be pending).
    const nextCursorAt = ok
      ? window.forced && existingCursor
        ? existingCursor
        : startedAt
      : existingCursor;

    const set: Record<string, unknown> = {
      lastRunAt: now,
      "stats.lastDays": base.processed.length,
      "stats.lastFailed": base.failed.length,
      "stats.lastTruncated": base.truncatedDays.length,
      "stats.lastDurationMs": Date.now() - startedAt.getTime(),
    };
    if (ok) {
      set.lastSuccessAt = now;
      set.lastError = "";
    } else {
      set.lastError = base.failed.map((f) => `${f.day}: ${f.error}`).join("; ").slice(0, 300);
    }
    if (nextCursorAt) set.cursor = { createdAt: nextCursorAt };

    await AnalyticsCheckpoint.updateOne(
      { key: CHECKPOINT_KEY },
      {
        $set: set,
        $inc: { "stats.runs": 1, ...(ok ? {} : { "stats.failedRuns": 1 }) },
        $unset: { runningUntil: "" },
      },
    );
    locked = false;

    return finish({ ...base, ok });
  } catch (e) {
    const error = errMessage(e);
    console.error("[fp-analytics/aggregate] failed:", e);
    return finish({ ...base, ok: false, error });
  } finally {
    if (locked) {
      try {
        await AnalyticsCheckpoint.updateOne(
          { key: CHECKPOINT_KEY },
          { $unset: { runningUntil: "" }, $set: { lastRunAt: new Date() } },
        );
      } catch {
        // lock expires on its own
      }
    }
  }
}
