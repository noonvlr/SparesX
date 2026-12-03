import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_ANALYTICS_COOKIE,
  VISIT_ID_COOKIE,
} from "@/lib/auth/cookieNames";
import { getOptionalUser } from "@/lib/auth/getOptionalUser";
import { connectDB } from "@/lib/db/connect";
import {
  isLikelyBot,
  isVisitorId,
  VISIT_RETENTION_DAYS,
} from "@/lib/analytics/visitRules";
import { MAX_BATCH_EVENTS, MAX_PAYLOAD, SESSION_IDLE_MS, isFpAnalyticsEnabled } from "@/lib/fp-analytics/config";
import { ingestEventBatch } from "@/lib/fp-analytics/ingest";
import { isSessionId } from "@/lib/fp-analytics/validate";
import { checkRateLimit, clientIpFromRequest } from "@/lib/security/authRateLimit";

const VISITOR_MAX_AGE_SEC = VISIT_RETENTION_DAYS * 24 * 60 * 60;
const SESSION_MAX_AGE_SEC = Math.floor(SESSION_IDLE_MS / 1000);

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Batched first-party analytics ingest. Visitor/session ids come from httpOnly
 * cookies (created here when missing); client-supplied ids and userId are ignored.
 */
export async function POST(req: NextRequest) {
  if (!isFpAnalyticsEnabled()) {
    return NextResponse.json({ ok: true, disabled: true }, { headers: NO_STORE });
  }

  if (isLikelyBot(req.headers.get("user-agent"))) {
    return NextResponse.json({ ok: true, filtered: true }, { headers: NO_STORE });
  }

  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_PAYLOAD) {
    return NextResponse.json({ ok: false, message: "Payload too large" }, { status: 413 });
  }

  const existingVisitor = req.cookies.get(VISIT_ID_COOKIE)?.value;
  const existingSession = req.cookies.get(SESSION_ANALYTICS_COOKIE)?.value;
  const visitorId = isVisitorId(existingVisitor) ? existingVisitor : randomBytes(16).toString("hex");
  const sessionId = isSessionId(existingSession) ? existingSession : randomBytes(16).toString("hex");
  const isNewVisitor = !isVisitorId(existingVisitor);

  const rate = checkRateLimit({
    key: `fp-events:${visitorId}:${clientIpFromRequest(req)}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
    );
  }

  let body: { events?: unknown } | null = null;
  try {
    const text = await req.text();
    if (text.length > MAX_PAYLOAD) {
      return NextResponse.json({ ok: false, message: "Payload too large" }, { status: 413 });
    }
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON" }, { status: 400 });
  }

  const events = Array.isArray(body?.events) ? body.events : null;
  if (!events?.length || events.length > MAX_BATCH_EVENTS) {
    return NextResponse.json({ ok: false, message: "Invalid events" }, { status: 400 });
  }

  try {
    await connectDB();
    const user = await getOptionalUser(req).catch(() => null);
    const result = await ingestEventBatch({
      events,
      visitorId,
      sessionId,
      userId: user?.id,
      userAgent: req.headers.get("user-agent"),
      geo: {
        country: req.headers.get("x-vercel-ip-country"),
        region: req.headers.get("x-vercel-ip-country-region"),
      },
      isNewVisitor,
    });

    const res = NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
    res.cookies.set(VISIT_ID_COOKIE, visitorId, cookieOptions(VISITOR_MAX_AGE_SEC));
    res.cookies.set(SESSION_ANALYTICS_COOKIE, sessionId, cookieOptions(SESSION_MAX_AGE_SEC));
    return res;
  } catch (err) {
    console.warn("[analytics/events] ingest failed:", err instanceof Error ? err.name : "error");
    return NextResponse.json({ ok: false, message: "Unavailable" }, { status: 503, headers: NO_STORE });
  }
}
