import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { AnalyticsDaily } from "@/lib/models/AnalyticsDaily";
import { AnalyticsCheckpoint } from "@/lib/models/AnalyticsCheckpoint";
import {
  BATCH_SIZE,
  MAX_BATCH_EVENTS,
  RAW_TTL_DAYS,
  SCHEMA_VERSION,
  isFpAnalyticsEnabled,
} from "@/lib/fp-analytics/config";
import { CHECKPOINT_KEY } from "@/lib/fp-analytics/aggregate";

export const dynamic = "force-dynamic";

const STALE_MS = 36 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const now = Date.now();
    const since24 = new Date(now - 24 * 60 * 60 * 1000);

    const [checkpoint, accepted24h, byType, newest, oldest, lastDaily, dailyDocs] =
      await Promise.all([
        AnalyticsCheckpoint.findOne({ key: CHECKPOINT_KEY }).lean(),
        AnalyticsEvent.countDocuments({ createdAt: { $gte: since24 } }).maxTimeMS(8000),
        AnalyticsEvent.aggregate<{ _id: string; n: number }>([
          { $match: { createdAt: { $gte: since24 } } },
          { $group: { _id: "$type", n: { $sum: 1 } } },
          { $sort: { n: -1 } },
          { $limit: 12 },
        ]).option({ maxTimeMS: 8000 }),
        AnalyticsEvent.findOne().sort({ createdAt: -1 }).select("createdAt").lean(),
        AnalyticsEvent.findOne().sort({ createdAt: 1 }).select("createdAt").lean(),
        AnalyticsDaily.findOne().sort({ day: -1 }).select("day updatedAt").lean(),
        AnalyticsDaily.estimatedDocumentCount(),
      ]);

    const lastSuccessAt = checkpoint?.lastSuccessAt ?? null;
    const aggregationStale =
      !lastSuccessAt || now - new Date(lastSuccessAt).getTime() > STALE_MS;
    const warnings: string[] = [];
    if (!isFpAnalyticsEnabled()) warnings.push("Ingestion is disabled (FP_ANALYTICS_ENABLED=false).");
    if (accepted24h === 0) warnings.push("No events accepted in the last 24 hours.");
    if (!checkpoint) warnings.push("Aggregation has never run.");
    else if (aggregationStale) warnings.push("Last successful aggregation is older than 36 hours.");
    if (checkpoint?.lastError) warnings.push(`Last aggregation error: ${checkpoint.lastError}`);

    return NextResponse.json({
      status: warnings.length ? "warning" : "ok",
      warnings,
      ingestion: {
        enabled: isFpAnalyticsEnabled(),
        accepted24h,
        byType24h: byType.map((b) => ({ type: b._id, count: b.n })),
        newestEventAt: newest?.createdAt ?? null,
        oldestEventAt: oldest?.createdAt ?? null,
        note: "Rejected/duplicate events are not persisted, so only accepted events are counted.",
      },
      aggregation: {
        checkpointKey: CHECKPOINT_KEY,
        exists: Boolean(checkpoint),
        lastRunAt: checkpoint?.lastRunAt ?? null,
        lastSuccessAt,
        lastError: checkpoint?.lastError || null,
        cursorAt: checkpoint?.cursor?.createdAt ?? null,
        runningUntil: checkpoint?.runningUntil ?? null,
        stats: checkpoint?.stats ?? {},
        stale: aggregationStale,
        dailyDocs,
        latestDay: lastDaily?.day ?? null,
      },
      retention: {
        rawTtlDays: RAW_TTL_DAYS,
        schemaVersion: SCHEMA_VERSION,
        batchSize: BATCH_SIZE,
        maxBatchEvents: MAX_BATCH_EVENTS,
        dailyRollups: "kept indefinitely",
      },
    });
  } catch (error) {
    console.error("[admin/analytics/health GET]", error);
    return NextResponse.json(
      { message: "Failed to load analytics health" },
      { status: 500 },
    );
  }
}
