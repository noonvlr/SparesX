import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import {
  coverageJson,
  parsePage,
  parseReportRange,
  productLabels,
  rangeJson,
  readDailyRollups,
  readProductTotals,
  safeRatio,
} from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

const SORTS = [
  "views",
  "impressions",
  "uniqueViewers",
  "contacts",
  "favourites",
  "ctr",
  "contactRate",
] as const;
type SortKey = (typeof SORTS)[number];

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const rr = parseReportRange(searchParams);
    const { page, limit } = parsePage(searchParams);
    const sortParam = searchParams.get("sort") || "views";
    const sort: SortKey = (SORTS as readonly string[]).includes(sortParam)
      ? (sortParam as SortKey)
      : "views";
    const dir = searchParams.get("order") === "asc" ? 1 : -1;

    const cur = await readDailyRollups(rr.range);
    const totals = await readProductTotals(rr.range, cur.live);

    const rows = totals.map((r) => ({
      productId: r.productId,
      impressions: r.impressions,
      views: r.views,
      uniqueViewers: r.uniqueViewers,
      contacts: r.contacts,
      contactClicks: r.contactClicks,
      whatsappClicks: r.whatsappClicks,
      messageClicks: r.messageClicks,
      favourites: r.favourites,
      ctr: safeRatio(r.views, r.impressions),
      contactRate: safeRatio(r.contacts, r.views),
    }));

    rows.sort((a, b) => {
      const av = (a[sort] ?? -1) as number;
      const bv = (b[sort] ?? -1) as number;
      return (av - bv) * dir || b.views - a.views || a.productId.localeCompare(b.productId);
    });

    const total = rows.length;
    const slice = rows.slice((page - 1) * limit, page * limit);
    const labels = await productLabels(slice.map((r) => r.productId));

    return NextResponse.json({
      range: rangeJson(rr),
      sort,
      order: dir === 1 ? "asc" : "desc",
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
      items: slice.map((r) => ({
        ...r,
        name: labels.get(r.productId)?.name ?? null,
        slug: labels.get(r.productId)?.slug ?? null,
      })),
      // `uniqueViewers` is a sum of per-day uniques (not de-duplicated across days).
      coverage: coverageJson(cur),
    });
  } catch (error) {
    console.error("[admin/analytics/products GET]", error);
    return NextResponse.json(
      { message: "Failed to load product analytics" },
      { status: 500 },
    );
  }
}
