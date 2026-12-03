import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import {
  coverageJson,
  exactUniqueVisitors,
  parseReportRange,
  pctChange,
  productLabels,
  rangeJson,
  readDailyRollups,
  readProductTotals,
  safeRatio,
  topEntries,
} from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const rr = parseReportRange(searchParams);
    const now = new Date();

    const [cur, prev, uniqCur, uniqPrev] = await Promise.all([
      readDailyRollups(rr.range, now),
      readDailyRollups(rr.previous, now),
      exactUniqueVisitors(rr.range, now),
      exactUniqueVisitors(rr.previous, now),
    ]);

    const kpi = (
      key: string,
      label: string,
      value: number,
      previous: number,
      extra: { unit?: "count" | "ratio"; exact?: boolean } = {},
    ) => ({
      key,
      label,
      value,
      previous,
      change: pctChange(value, previous),
      unit: extra.unit ?? "count",
      ...(extra.exact !== undefined ? { exact: extra.exact } : {}),
    });

    const c = cur.totals;
    const p = prev.totals;
    const kpis = [
      kpi("uniqueVisitors", "Visitors", uniqCur ?? c.uniqueVisitors, uniqPrev ?? p.uniqueVisitors, {
        exact: uniqCur !== null && uniqPrev !== null,
      }),
      kpi("sessions", "Sessions", c.sessions, p.sessions),
      kpi("pageViews", "Page views", c.pageViews, p.pageViews),
      kpi(
        "engagementRate",
        "Engagement rate",
        safeRatio(c.engagedSessions, c.sessions) ?? 0,
        safeRatio(p.engagedSessions, p.sessions) ?? 0,
        { unit: "ratio" },
      ),
      kpi("productViews", "Product views", c.productViews, p.productViews),
      kpi("impressions", "Impressions", c.impressions, p.impressions),
      kpi("contacts", "Contact clicks", c.contacts, p.contacts),
      kpi("searches", "Searches", c.searches, p.searches),
      kpi("registrations", "Registrations", c.registrations, p.registrations),
      kpi("listings", "Listings created", c.listings, p.listings),
      kpi("requests", "Requests created", c.requests, p.requests),
    ];

    const productRows = (await readProductTotals(rr.range, cur.live))
      .sort((a, b) => b.views - a.views || b.impressions - a.impressions)
      .slice(0, 10);
    const labels = await productLabels(productRows.map((r) => r.productId));
    const topProducts = productRows.map((r) => ({
      productId: r.productId,
      name: labels.get(r.productId)?.name ?? null,
      slug: labels.get(r.productId)?.slug ?? null,
      views: r.views,
      impressions: r.impressions,
      contacts: r.contacts,
    }));

    return NextResponse.json({
      range: rangeJson(rr),
      kpis,
      series: cur.series.map((d) => ({
        day: d.day,
        source: d.source,
        uniqueVisitors: d.uniqueVisitors,
        sessions: d.sessions,
        pageViews: d.pageViews,
        productViews: d.productViews,
        impressions: d.impressions,
        contacts: d.contacts,
      })),
      topChannels: topEntries(cur.byChannel, 6),
      topProducts,
      coverage: coverageJson(cur),
    });
  } catch (error) {
    console.error("[admin/analytics/overview GET]", error);
    return NextResponse.json(
      { message: "Failed to load analytics overview" },
      { status: 500 },
    );
  }
}
