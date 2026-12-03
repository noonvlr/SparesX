import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { RAW_TTL_DAYS } from "@/lib/fp-analytics/config";
import {
  coverageJson,
  parseReportRange,
  rangeJson,
  readDailyRollups,
  safeRatio,
  topEntries,
} from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

async function rawBreakdowns(start: Date, end: Date) {
  const group = (field: string) => [
    { $group: { _id: { $ifNull: [`$${field}`, "unknown"] }, n: { $sum: 1 } } },
    { $sort: { n: -1 as const } },
    { $limit: 10 },
  ];
  const [res] = await AnalyticsEvent.aggregate<{
    countries: Array<{ _id: string; n: number }>;
    browsers: Array<{ _id: string; n: number }>;
    os: Array<{ _id: string; n: number }>;
  }>([
    { $match: { type: "session_start", createdAt: { $gte: start, $lt: end } } },
    {
      $facet: {
        countries: group("country"),
        browsers: group("browser"),
        os: group("os"),
      },
    },
  ]).option({ maxTimeMS: 8000 });
  const shape = (rows: Array<{ _id: string; n: number }> = []) =>
    rows.map((r) => ({ key: r._id, value: r.n }));
  return {
    countries: shape(res?.countries),
    browsers: shape(res?.browsers),
    os: shape(res?.os),
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const rr = parseReportRange(new URL(req.url).searchParams);
    const now = new Date();
    const cur = await readDailyRollups(rr.range, now);
    const t = cur.totals;

    const withinRetention =
      rr.range.start >= new Date(now.getTime() - RAW_TTL_DAYS * 24 * 60 * 60 * 1000);
    const raw = withinRetention
      ? await rawBreakdowns(rr.range.start, rr.range.end).catch(() => null)
      : null;

    return NextResponse.json({
      range: rangeJson(rr),
      devices: topEntries(cur.byDevice, 6),
      visitorType: {
        // Sessions flagged `isNewVisitor` on session_start vs the rest.
        newSessions: t.newVisitors,
        returningSessions: Math.max(0, t.sessions - t.newVisitors),
        sessions: t.sessions,
        newShare: safeRatio(t.newVisitors, t.sessions),
        available: t.sessions > 0,
      },
      // Raw-only dimensions; null when the range is older than raw retention.
      countries: raw?.countries ?? null,
      browsers: raw?.browsers ?? null,
      operatingSystems: raw?.os ?? null,
      coverage: coverageJson(cur),
    });
  } catch (error) {
    console.error("[admin/analytics/audience GET]", error);
    return NextResponse.json(
      { message: "Failed to load audience analytics" },
      { status: 500 },
    );
  }
}
