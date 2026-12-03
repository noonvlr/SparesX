import { AnalyticsEvent, type AnalyticsEventDoc } from "@/lib/models/AnalyticsEvent";
import { MAX_BATCH_EVENTS } from "./config";
import { parseDevice, type ParsedDevice } from "./device";
import { cleanString } from "./sanitize";
import { validateIncomingEvent, type ValidatedEvent } from "./validate";

export type Geo = { country?: string | null; region?: string | null };

export type IngestInput = {
  events: unknown[];
  visitorId: string;
  sessionId: string;
  userId?: string | null;
  userAgent?: string | null;
  geo?: Geo;
  /** Visitor cookie did not exist before this request. */
  isNewVisitor?: boolean;
};

export type IngestResult = {
  accepted: number;
  rejected: number;
  duplicates: number;
};

export type EventContext = {
  visitorId?: string;
  sessionId?: string;
  userId?: string | null;
  device: ParsedDevice;
  geo?: Geo;
};

export function cleanGeo(geo?: Geo): { country?: string; region?: string } {
  const out: { country?: string; region?: string } = {};
  const country = cleanString(geo?.country ?? undefined, 2)?.toUpperCase();
  if (country && /^[A-Z]{2}$/.test(country)) out.country = country;
  const region = cleanString(geo?.region ?? undefined, 8)?.toUpperCase();
  if (region && /^[A-Z0-9-]{1,8}$/.test(region)) out.region = region;
  return out;
}

export function buildEventDoc(
  event: ValidatedEvent,
  ctx: EventContext,
): Omit<AnalyticsEventDoc, "createdAt"> {
  const { device, geo } = ctx;
  return {
    ...event,
    ...(ctx.visitorId ? { visitorId: ctx.visitorId } : {}),
    ...(ctx.sessionId ? { sessionId: ctx.sessionId } : {}),
    ...(ctx.userId ? { userId: ctx.userId } : {}),
    device: device.device,
    browser: device.browser,
    os: device.os,
    ...cleanGeo(geo),
  };
}

type BulkError = {
  code?: number;
  writeErrors?: Array<{ code?: number; err?: { code?: number } }>;
};

function writeErrorCode(e: { code?: number; err?: { code?: number } }): number | undefined {
  return e.code ?? e.err?.code;
}

/**
 * Validate and persist a client batch. Visitor/session/user come from the
 * server (cookies + session), never from event bodies. Caller must have
 * connected to MongoDB.
 */
export async function ingestEventBatch(input: IngestInput): Promise<IngestResult> {
  const result: IngestResult = { accepted: 0, rejected: 0, duplicates: 0 };
  const items = input.events.slice(0, MAX_BATCH_EVENTS);
  result.rejected += input.events.length - items.length;

  const ctx: EventContext = {
    visitorId: input.visitorId,
    sessionId: input.sessionId,
    userId: input.userId,
    device: parseDevice(input.userAgent),
    geo: input.geo,
  };

  const seen = new Set<string>();
  const now = Date.now();
  const docs: Array<Omit<AnalyticsEventDoc, "createdAt">> = [];

  for (const item of items) {
    const res = validateIncomingEvent(item, { origin: "client", now });
    if (!res.ok) {
      result.rejected += 1;
      continue;
    }
    const { event } = res;
    if (seen.has(event.eventId)) {
      result.duplicates += 1;
      continue;
    }
    seen.add(event.eventId);

    if (event.type === "session_start" && input.isNewVisitor !== undefined) {
      event.meta = { ...event.meta, isNewVisitor: input.isNewVisitor };
    }
    docs.push(buildEventDoc(event, ctx));
  }

  if (!docs.length) return result;

  try {
    await AnalyticsEvent.insertMany(docs, { ordered: false });
    result.accepted += docs.length;
  } catch (err) {
    const writeErrors = (err as BulkError).writeErrors;
    if (!Array.isArray(writeErrors) || !writeErrors.length) throw err;
    const dupes = writeErrors.filter((e) => writeErrorCode(e) === 11000).length;
    const failed = writeErrors.length - dupes;
    result.duplicates += dupes;
    result.rejected += failed;
    result.accepted += docs.length - writeErrors.length;
  }

  return result;
}
