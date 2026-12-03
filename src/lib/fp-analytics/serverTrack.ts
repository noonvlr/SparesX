import { randomUUID } from "crypto";
import { VISIT_ID_COOKIE, SESSION_ANALYTICS_COOKIE } from "@/lib/auth/cookieNames";
import { isLikelyBot, isVisitorId } from "@/lib/analytics/visitRules";
import { AnalyticsEvent } from "@/lib/models/AnalyticsEvent";
import { isFpAnalyticsEnabled } from "./config";
import { parseDevice } from "./device";
import { buildEventDoc, type Geo } from "./ingest";
import type { ServerEventType } from "./registry";
import { isSessionId, validateIncomingEvent } from "./validate";

export type ServerTrackFields = {
  /** Stable id for idempotent events (e.g. `listing_sold:<productId>`). */
  eventId?: string;
  entityId?: string;
  path?: string;
  userId?: string | null;
  visitorId?: string | null;
  sessionId?: string | null;
  userAgent?: string | null;
  geo?: Geo;
  meta?: Record<string, unknown>;
};

type RequestLike = {
  cookies: { get(name: string): { value: string } | undefined };
  headers: { get(name: string): string | null };
};

/** Pull visitor/session/UA from a request so server events join the same journey. */
export function fpIdentityFromRequest(
  req: RequestLike,
): Pick<ServerTrackFields, "visitorId" | "sessionId" | "userAgent" | "geo"> {
  const vid = req.cookies.get(VISIT_ID_COOKIE)?.value;
  const sid = req.cookies.get(SESSION_ANALYTICS_COOKIE)?.value;
  return {
    visitorId: isVisitorId(vid) ? vid : null,
    sessionId: isSessionId(sid) ? sid : null,
    userAgent: req.headers.get("user-agent"),
    geo: {
      country: req.headers.get("x-vercel-ip-country"),
      region: req.headers.get("x-vercel-ip-country-region"),
    },
  };
}

async function write(type: ServerEventType, fields: ServerTrackFields): Promise<void> {
  if (!isFpAnalyticsEnabled()) return;
  if (isLikelyBot(fields.userAgent)) return;

  const res = validateIncomingEvent(
    {
      eventId: fields.eventId || randomUUID(),
      type,
      ts: Date.now(),
      path: fields.path,
      entityId: fields.entityId,
      meta: fields.meta,
    },
    { origin: "server" },
  );
  if (!res.ok) return;

  const { connectDB } = await import("@/lib/db/connect");
  await connectDB();

  const doc = buildEventDoc(res.event, {
    visitorId: isVisitorId(fields.visitorId) ? fields.visitorId : undefined,
    sessionId: isSessionId(fields.sessionId) ? fields.sessionId : undefined,
    userId: fields.userId,
    device: parseDevice(fields.userAgent),
    geo: fields.geo,
  });

  try {
    await AnalyticsEvent.create(doc);
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }
}

/**
 * Fire-and-forget write for authoritative events. Never throws and never
 * blocks the caller; failures are logged at warn level only.
 */
export function trackServerEvent(type: ServerEventType, fields: ServerTrackFields = {}): void {
  try {
    void write(type, fields).catch((err) => {
      console.warn("[fp-analytics] server track failed:", err instanceof Error ? err.name : "error");
    });
  } catch {
    // never surface analytics failures
  }
}
