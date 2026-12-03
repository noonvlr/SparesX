export const BATCH_SIZE = 20;
export const FLUSH_MS = 25_000;
export const MAX_QUEUE = 100;
export const MAX_PAYLOAD = 32_000;
export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const RAW_TTL_DAYS = 30;
export const ENGAGED_MS = 10_000;
export const IMPRESSION_RATIO = 0.5;
export const IMPRESSION_MS = 1000;
export const SCHEMA_VERSION = 1;

/** Server cap per request (client sends BATCH_SIZE). */
export const MAX_BATCH_EVENTS = 25;
/** Allowed client clock drift when trusting `ts`. */
export const MAX_TS_SKEW_MS = 24 * 60 * 60 * 1000;
export const ANALYTICS_ENDPOINT = "/api/analytics/events";

/** Soft kill switch; on unless explicitly set to "false". */
export function isFpAnalyticsEnabled(): boolean {
  return process.env.FP_ANALYTICS_ENABLED !== "false";
}
