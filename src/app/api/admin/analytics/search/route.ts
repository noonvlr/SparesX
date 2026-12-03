import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import {
  coverageJson,
  parsePage,
  parseReportRange,
  pctChange,
  rangeJson,
  readDailyRollups,
  readSearchTotals,
  safeRatio,
} from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const rr = parseReportRange(searchParams);
    const { limit } = parsePage(searchParams, { defaultLimit: 20, maxLimit: 100 });
    const now = new Date();

    const [cur, prev] = await Promise.all([
      readDailyRollups(rr.range, now),
      readDailyRollups(rr.previous, now),
    ]);
    const rows = await readSearchTotals(rr.range, cur.live);

    const topQueries = [...rows]
      .sort((a, b) => b.searches - a.searches || a.queryKey.localeCompare(b.queryKey))
      .slice(0, limit)
      .map((r) => ({
        query: r.queryKey,
        searches: r.searches,
        uniqueSearchers: r.uniqueSearchers,
        zeroResults: r.zeroResults,
        zeroRate: safeRatio(r.zeroResults, r.searches),
      }));

    const zeroResultQueries = rows
      .filter((r) => r.zeroResults > 0)
      .sort((a, b) => b.zeroResults - a.zeroResults || a.queryKey.localeCompare(b.queryKey))
      .slice(0, limit)
      .map((r) => ({
        query: r.queryKey,
        searches: r.searches,
        zeroResults: r.zeroResults,
        zeroRate: safeRatio(r.zeroResults, r.searches),
      }));

    const t = cur.totals;
    const p = prev.totals;
    return NextResponse.json({
      range: rangeJson(rr),
      totals: {
        searches: t.searches,
        zeroResultSearches: t.zeroResultSearches,
        zeroRate: safeRatio(t.zeroResultSearches, t.searches),
        searchesChange: pctChange(t.searches, p.searches),
        previousSearches: p.searches,
      },
      topQueries,
      zeroResultQueries,
      coverage: coverageJson(cur),
    });
  } catch (error) {
    console.error("[admin/analytics/search GET]", error);
    return NextResponse.json(
      { message: "Failed to load search analytics" },
      { status: 500 },
    );
  }
}
