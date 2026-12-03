import { MAX_TS_SKEW_MS, SCHEMA_VERSION } from "./config";
import {
  classifyChannel,
  normalizeHost,
  parseUtm,
  type Utm,
} from "./attribution";
import {
  CHANNELS,
  isClientEvent,
  isServerEvent,
  requiresEntityId,
  type Channel,
  type FpEventType,
} from "./registry";
import { boundMeta, cleanPath, cleanString, isExcludedPath } from "./sanitize";

export type EventOrigin = "client" | "server";

export type ValidatedEvent = Utm & {
  eventId: string;
  type: FpEventType;
  schemaVersion: number;
  /** Client event time, clamped to ±24h of server time. */
  ts: Date;
  path?: string;
  entityId?: string;
  channel?: Channel;
  referrerHost?: string;
  meta?: Record<string, unknown>;
};

export type ValidationResult =
  | { ok: true; event: ValidatedEvent }
  | { ok: false; reason: string };

const EVENT_ID_RE = /^[A-Za-z0-9_:.-]{8,80}$/;
const ENTITY_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const SESSION_ID_RE = /^[a-f0-9]{32}$/;
const UTM_FIELDS = [
  ["utmSource", "utm_source"],
  ["utmMedium", "utm_medium"],
  ["utmCampaign", "utm_campaign"],
  ["utmContent", "utm_content"],
  ["utmTerm", "utm_term"],
] as const;

export function isSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID_RE.test(value);
}

function clampTs(value: unknown, now: number): Date {
  const n = typeof value === "number" && Number.isFinite(value) ? value : now;
  return new Date(Math.min(now + MAX_TS_SKEW_MS, Math.max(now - MAX_TS_SKEW_MS, n)));
}

/**
 * Validate one batch item. `origin: "client"` accepts only browser-allowed
 * types; `"server"` allows authoritative server events.
 */
export function validateIncomingEvent(
  raw: unknown,
  opts: { origin?: EventOrigin; now?: number } = {},
): ValidationResult {
  const { origin = "client", now = Date.now() } = opts;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "not_object" };
  }
  const row = raw as Record<string, unknown>;

  const type = row.type;
  const allowed = origin === "client" ? isClientEvent(type) : isServerEvent(type);
  if (!allowed) return { ok: false, reason: "unknown_type" };
  const eventType = type as FpEventType;

  const eventId = typeof row.eventId === "string" ? row.eventId : "";
  if (!EVENT_ID_RE.test(eventId)) return { ok: false, reason: "bad_event_id" };

  const path = row.path === undefined ? undefined : cleanPath(row.path);
  if (row.path !== undefined && !path) return { ok: false, reason: "bad_path" };
  if (path && isExcludedPath(path)) return { ok: false, reason: "excluded_path" };

  let entityId: string | undefined;
  if (row.entityId !== undefined && row.entityId !== null && row.entityId !== "") {
    const id = cleanString(String(row.entityId), 64);
    if (!id || !ENTITY_ID_RE.test(id)) return { ok: false, reason: "bad_entity_id" };
    entityId = id;
  }
  if (requiresEntityId(eventType) && !entityId) {
    return { ok: false, reason: "missing_entity_id" };
  }

  const utmParams = new URLSearchParams();
  for (const [field, key] of UTM_FIELDS) {
    const v = row[field];
    if (typeof v === "string") utmParams.set(key, v);
  }
  const utm = parseUtm(utmParams);

  const referrerHost = normalizeHost(
    typeof row.referrerHost === "string" ? row.referrerHost : undefined,
  );

  let channel: Channel | undefined;
  if (typeof row.channel === "string" && (CHANNELS as readonly string[]).includes(row.channel)) {
    channel = row.channel as Channel;
  } else if (referrerHost || Object.keys(utm).length) {
    channel = classifyChannel(referrerHost, utm);
  }

  const event: ValidatedEvent = {
    eventId,
    type: eventType,
    schemaVersion: SCHEMA_VERSION,
    ts: clampTs(row.ts, now),
    ...utm,
  };
  if (path) event.path = path;
  if (entityId) event.entityId = entityId;
  if (channel) event.channel = channel;
  if (referrerHost) event.referrerHost = referrerHost;
  const meta = boundMeta(eventType, row.meta);
  if (meta) event.meta = meta;

  return { ok: true, event };
}
