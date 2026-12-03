import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { RAW_TTL_DAYS } from "@/lib/fp-analytics/config";
import {
  coverageJson,
  parseReportRange,
  pctChange,
  rangeJson,
  readDailyRollups,
  safeRatio,
} from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

async function rawSources(start: Date, end: Date) {
  const top = (field: string) => [
    { $match: { [field]: { $type: "string" } } },
    { $group: { _id: `$${field}`, n: { $sum: 1 } } },
    { $sort: { n: -1 as const } },
    { $limit: 10 },
  ];
  const [res] = await AnalyticsEvent.aggregate<{
    referrers: Array<{ _id: string; n: number }>;
    campaigns: Array<{ _id: string; n: number }>;
    sources: Array<{ _id: string; n: number }>;
  }>([
    { $match: { type: "session_start", createdAt: { $gte: start, $lt: end } } },
    {
      $facet: {
        referrers: top("referrerHost"),
        campaigns: top("utmCampaign"),
        sources: top("utmSource"),
      },
    },
  ]).option({ maxTimeMS: 8000 });
  const shape = (rows: Array<{ _id: string; n: number }> = []) =>
    rows.map((r) => ({ key: r._id, value: r.n }));
  return {
    referrers: shape(res?.referrers),
    campaigns: shape(res?.campaigns),
    sources: shape(res?.sources),
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const rr = parseReportRange(new URL(req.url).searchParams);
    const now = new Date();
    const [cur, prev] = await Promise.all([
      readDailyRollups(rr.range, now),
      readDailyRollups(rr.previous, now),
    ]);

    const total = Object.values(cur.byChannel).reduce((a, b) => a + b, 0);
    const keys = new Set([...Object.keys(cur.byChannel), ...Object.keys(prev.byChannel)]);
    const channels = [...keys]
      .map((key) => {
        const sessions = cur.byChannel[key] ?? 0;
        const previous = prev.byChannel[key] ?? 0;
        return {
          key,
          sessions,
          share: safeRatio(sessions, total),
          previous,
          change: pctChange(sessions, previous),
        };
      })
      .filter((c) => c.sessions > 0 || c.previous > 0)
      .sort((a, b) => b.sessions - a.sessions || a.key.localeCompare(b.key));

    const withinRetention =
      rr.range.start >= new Date(now.getTime() - RAW_TTL_DAYS * 24 * 60 * 60 * 1000);
    const raw = withinRetention
      ? await rawSources(rr.range.start, rr.range.end).catch(() => null)
      : null;

    return NextResponse.json({
      range: rangeJson(rr),
      totalSessions: total,
      channels,
      // Raw-only; null when the range is older than raw retention.
      referrers: raw?.referrers ?? null,
      utmSources: raw?.sources ?? null,
      utmCampaigns: raw?.campaigns ?? null,
      coverage: coverageJson(cur),
    });
  } catch (error) {
    console.error("[admin/analytics/acquisition GET]", error);
    return NextResponse.json(
      { message: "Failed to load acquisition analytics" },
      { status: 500 },
    );
  }
}
