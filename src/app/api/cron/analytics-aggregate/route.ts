import { NextRequest, NextResponse } from "next/server";
import { runAnalyticsAggregation } from "@/lib/fp-analytics/aggregate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron: recompute first-party analytics rollups (IST days).
 * Auth: Authorization: Bearer ${CRON_SECRET}
 * Optional `?days=N` forces a backfill of the last N IST days (max 90).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[cron/analytics-aggregate] CRON_SECRET is not configured");
    return NextResponse.json(
      { message: "Cron not configured" },
      { status: 503 },
    );
  }

  const auth = req.headers.get("authorization") || "";
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const daysParam = Number(new URL(req.url).searchParams.get("days"));
  const limitDays =
    Number.isFinite(daysParam) && daysParam > 0 ? daysParam : undefined;

  const summary = await runAnalyticsAggregation({ limitDays });
  console.log("[cron/analytics-aggregate]", {
    ok: summary.ok,
    processed: summary.processed.length,
    failed: summary.failed.length,
    skipped: summary.skipped,
    durationMs: summary.durationMs,
  });
  return NextResponse.json(summary, { status: summary.ok || summary.skipped ? 200 : 500 });
}
