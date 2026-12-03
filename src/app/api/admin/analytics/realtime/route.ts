import { NextRequest, NextResponse } from "next/server";
import { isAdminError, requireAdmin } from "@/lib/auth/requireAdmin";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { productLabels } from "@/lib/fp-analytics/report";

export const dynamic = "force-dynamic";

const WINDOW_MIN = 30;
const ACTIVE_MIN = 5;
const MAX_EVENTS = 20_000;

type Bucket = { _id: string | number | null; n: number };

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (isAdminError(admin)) return admin;

  try {
    const now = Date.now();
    const since = new Date(now - WINDOW_MIN * 60_000);
    const activeSince = new Date(now - ACTIVE_MIN * 60_000);

    const top = (match: Record<string, unknown>, field: string, limit = 8) => [
      { $match: match },
      { $group: { _id: `$${field}`, n: { $sum: 1 } } },
      { $sort: { n: -1 as const } },
      { $limit: limit },
    ];

    const [res] = await AnalyticsEvent.aggregate<{
      visitors30: Array<{ n: number }>;
      visitors5: Array<{ n: number }>;
      total: Array<{ n: number }>;
      perMinute: Bucket[];
      pages: Bucket[];
      products: Bucket[];
      devices: Bucket[];
      channels: Bucket[];
    }>([
      { $match: { createdAt: { $gte: since } } },
      { $limit: MAX_EVENTS },
      { $project: { type: 1, createdAt: 1, visitorId: 1, path: 1, entityId: 1, device: 1, channel: 1 } },
      {
        $facet: {
          total: [{ $count: "n" }],
          visitors30: [
            { $match: { visitorId: { $type: "string" } } },
            { $group: { _id: "$visitorId" } },
            { $count: "n" },
          ],
          visitors5: [
            { $match: { visitorId: { $type: "string" }, createdAt: { $gte: activeSince } } },
            { $group: { _id: "$visitorId" } },
            { $count: "n" },
          ],
          perMinute: [
            {
              $group: {
                _id: {
                  $floor: { $divide: [{ $subtract: ["$createdAt", since] }, 60_000] },
                },
                n: { $sum: 1 },
              },
            },
          ],
          pages: top({ type: "page_view", path: { $type: "string" } }, "path", 10),
          products: top({ type: "product_view", entityId: { $type: "string" } }, "entityId", 5),
          devices: top({ visitorId: { $type: "string" }, device: { $type: "string" } }, "device", 4),
          channels: top({ type: "session_start", channel: { $type: "string" } }, "channel", 6),
        },
      },
    ]).option({ maxTimeMS: 8000 });

    const minuteMap = new Map<number, number>();
    for (const b of res?.perMinute ?? []) minuteMap.set(Number(b._id), b.n);
    const perMinute = Array.from({ length: WINDOW_MIN }, (_, i) => ({
      minute: new Date(since.getTime() + i * 60_000).toISOString(),
      events: minuteMap.get(i) ?? 0,
    }));

    const labels = await productLabels(
      (res?.products ?? []).map((p) => String(p._id)),
    );

    const total = res?.total?.[0]?.n ?? 0;
    const body = {
      windowMinutes: WINDOW_MIN,
      generatedAt: new Date(now).toISOString(),
      truncated: total >= MAX_EVENTS,
      events: total,
      activeVisitors: res?.visitors5?.[0]?.n ?? 0,
      visitors30m: res?.visitors30?.[0]?.n ?? 0,
      perMinute,
      topPages: (res?.pages ?? []).map((b) => ({ path: String(b._id), views: b.n })),
      topProducts: (res?.products ?? []).map((b) => ({
        productId: String(b._id),
        name: labels.get(String(b._id))?.name ?? null,
        views: b.n,
      })),
      devices: (res?.devices ?? []).map((b) => ({ key: String(b._id), value: b.n })),
      channels: (res?.channels ?? []).map((b) => ({ key: String(b._id), value: b.n })),
    };

    return NextResponse.json(body, {
      headers: { "Cache-Control": "private, max-age=30" },
    });
  } catch (error) {
    console.error("[admin/analytics/realtime GET]", error);
    return NextResponse.json(
      { message: "Failed to load real-time analytics" },
      { status: 500 },
    );
  }
}
