import {
  MAX_META_BYTES,
  MAX_META_OBJECT_KEYS,
  MAX_META_STRING,
  META_ALLOWLIST,
  OBJECT_META_KEYS,
  SEARCH_META_KEYS,
  type FpEventType,
} from "./registry";

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const PHONE_RE = /\+?\d[\d\s().-]{6,}\d/g;
const MAX_QUERY = 120;
const SAFE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;

/** Trim, drop control chars, collapse whitespace. Returns undefined when empty. */
export function cleanString(value: unknown, max = 200): string | undefined {
  if (typeof value !== "string") return undefined;
  const out = value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return out || undefined;
}

function phoneLike(match: string): boolean {
  const digits = match.replace(/\D/g, "").length;
  return digits >= 10 || (match.startsWith("+") && digits >= 8);
}

/** Remove emails and phone numbers from free-text search; returns "" if nothing remains. */
export function redactSearchQuery(value: unknown, max = MAX_QUERY): string {
  if (typeof value !== "string") return "";
  const stripped = value
    .replace(CONTROL_CHARS, " ")
    .replace(EMAIL_RE, " ")
    .replace(PHONE_RE, (m) => (phoneLike(m) ? " " : m));
  return stripped.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Stable lower-case key for per-query rollups. */
export function searchQueryKey(value: unknown): string {
  return redactSearchQuery(value).toLowerCase();
}

/** Pathname only, no query/hash; undefined unless it looks like an app path. */
export function cleanPath(value: unknown, max = 200): string | undefined {
  const raw = cleanString(value, 500);
  if (!raw) return undefined;
  let path = raw;
  try {
    path = new URL(raw, "http://local.invalid").pathname;
  } catch {
    return undefined;
  }
  if (!path.startsWith("/")) return undefined;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  return path.slice(0, max);
}

const EXCLUDED_PATH = /^\/(admin|api|_next)(\/|$)/;

export function isExcludedPath(path: string | undefined | null): boolean {
  if (!path) return false;
  if (EXCLUDED_PATH.test(path)) return true;
  return /\.(js|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|txt|xml|json)$/i.test(path);
}

function boundScalar(key: string, value: unknown): string | number | boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return undefined;
    return Math.max(-1e9, Math.min(1e9, Math.round(value)));
  }
  if (typeof value === "string") {
    const s = SEARCH_META_KEYS.has(key)
      ? redactSearchQuery(value, MAX_META_STRING)
      : cleanString(value, MAX_META_STRING);
    return s || undefined;
  }
  return undefined;
}

/** Keep only allowlisted keys with bounded scalar values; undefined when empty. */
export function boundMeta(
  type: FpEventType,
  meta: unknown,
): Record<string, unknown> | undefined {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return undefined;
  const allowed = META_ALLOWLIST[type];
  if (!allowed?.length) return undefined;

  const src = meta as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of allowed) {
    const value = src[key];
    if (value === undefined || value === null) continue;

    if (OBJECT_META_KEYS.has(key)) {
      if (typeof value !== "object" || Array.isArray(value)) continue;
      const nested: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (Object.keys(nested).length >= MAX_META_OBJECT_KEYS) break;
        if (!SAFE_KEY.test(k)) continue;
        const scalar = boundScalar(k, v);
        if (scalar !== undefined) nested[k] = scalar;
      }
      if (Object.keys(nested).length) out[key] = nested;
      continue;
    }

    if (key === "landingPath") {
      const p = cleanPath(value);
      if (p) out[key] = p;
      continue;
    }

    const scalar = boundScalar(key, value);
    if (scalar !== undefined) out[key] = scalar;
  }

  if (!Object.keys(out).length) return undefined;
  if (JSON.stringify(out).length > MAX_META_BYTES) return undefined;
  return out;
}
