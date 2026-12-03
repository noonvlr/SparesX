/**
 * Client-safe public API for first-party analytics (pure modules only).
 *
 * Server-only modules are intentionally NOT re-exported here so a client
 * component importing `@/lib/fp-analytics` can never bundle mongoose:
 *   - `@/lib/fp-analytics/ingest`      (ingestEventBatch, buildEventDoc, cleanGeo)
 *   - `@/lib/fp-analytics/serverTrack` (trackServerEvent, fpIdentityFromRequest)
 *   - `@/lib/fp-analytics/aggregate`   (runAnalyticsAggregation, computeDayRollup)
 *   - `@/lib/fp-analytics/report`      (admin reporting readers)
 * DB-free helpers `rollup` and `reportRange` are import-safe anywhere.
 */

export * from "./config";
export * from "./registry";
export * from "./time";
export * from "./attribution";
export * from "./device";
export * from "./sanitize";
export * from "./validate";
