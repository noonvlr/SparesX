import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import { parseReportRange, readDailyRollups, toCsv } from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

/** CSV of the overview daily series. Aggregate counts only — no visitor/session ids. */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const rr = parseReportRange(new URL(req.url).searchParams);
    const cur = await readDailyRollups(rr.range);

    const csv = toCsv(
      [
        "day_ist",
        "source",
        "unique_visitors",
        "sessions",
        "new_visitor_sessions",
        "engaged_sessions",
        "page_views",
        "product_views",
        "impressions",
        "contact_clicks",
        "whatsapp_clicks",
        "message_clicks",
        "searches",
        "zero_result_searches",
        "registrations",
        "listings_created",
        "requests_created",
      ],
      cur.series.map((d) => [
        d.day,
        d.source,
        d.uniqueVisitors,
        d.sessions,
        d.newVisitors,
        d.engagedSessions,
        d.pageViews,
        d.productViews,
        d.impressions,
        d.contactClicks,
        d.whatsappClicks,
        d.messageClicks,
        d.searches,
        d.zeroResultSearches,
        d.registrations,
        d.listings,
        d.requests,
      ]),
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sparesx-analytics-${rr.range.from}_${rr.range.to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[admin/analytics/export GET]", error);
    return NextResponse.json({ message: "Failed to export analytics" }, { status: 500 });
  }
}
