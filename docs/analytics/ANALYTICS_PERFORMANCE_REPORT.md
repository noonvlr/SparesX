# Analytics Performance Report

**Date:** 2026-12-03  
**Method:** Architecture estimates + local unit tests. Production load not measured in this workstream (no deploy).

---

## Bundle & client

| Item | Estimate / note |
|------|-----------------|
| Additional JS | Small client modules: `fpTracker`, `PageViewTracker`, `ProductImpressionObserver`, provider (~few KB gzipped combined; no chart/analytics SDK) |
| Network pattern | Batched `POST /api/analytics/events` — default flush ≤25 events / 25s; `sendBeacon` / keepalive |
| Requests per session | ≪ events; typically 1–4 batches for a short browse (vs 1 request per impression previously avoided) |
| Render blocking | None — client-only; marketplace RSC paths do not await FP ingest |
| VisitBeacon | Retained (1 POST/day/browser) — separate from FP batches |

## Server / Mongo

| Item | Design target |
|------|----------------|
| Ingest | `insertMany` ordered:false; await before 200 (serverless-safe) |
| Rate limit | In-memory ~60 batches/min/visitor key (best-effort on serverless) |
| Aggregation | Daily cron `15 4 * * *`; recomputes touched IST days from raw |
| Dashboard | Prefer `AnalyticsDaily*` rollups; raw scan only for today / last ~3 missing days; realtime Cache-Control 30s |
| Indexes | `eventId` unique; `type+createdAt`; `visitorId+createdAt`; `entityId+type+createdAt`; TTL 30d |

## Traffic scenarios (estimates)

Assumptions: 4 pages/session, 12 card impressions/session, 8 other events → ~24 events/session; batch size 20 → ~2 ingest calls/session; raw event ~400 bytes.

| Daily visitors | Events/day | Ingest calls/day | Raw storage / 30d |
|----------------|------------|------------------|-------------------|
| 100 | ~2.4k | ~200 | ~29 MB |
| 1,000 | ~24k | ~2k | ~288 MB |
| 10,000 | ~240k | ~20k | ~2.9 GB |
| 100,000 | ~2.4M | ~200k | ~29 GB |

These are **estimates**, not measured production results. At 100k/day, raise batch size, consider sampling (`FP_ANALYTICS_SAMPLE_RATE`), or a dedicated analytics DB — request approval before paid infra.

## Objectives checklist

| Objective | Status |
|-----------|--------|
| No render-blocking analytics | Met (client queue) |
| No sync analytics writes on normal RSC product HTML | Met for FP client views; legacy `MarketplaceEvent` still fire-and-forget on PDP SSR |
| No per-impression HTTP | Met (batched IO observer) |
| Minimal JS SDK | Met (no third-party analytics SDK) |
| Cached dashboard summaries | Partial (HTTP cache on realtime; rollups for history) |
| Bounded workloads | Met (batch caps, day recompute, pagination) |

## Measured locally

- `npx tsx --test tests/unit/fpAnalytics*.test.ts` — **31 passed**
- Full `npm run build` — run as part of verification; analytics routes compile with App Router

## Gaps to measure post-deploy

1. p50/p95 ingest latency on Vercel `bom1`  
2. Aggregation duration vs raw volume  
3. Actual gzip size delta of marketplace client chunks  
4. Mongo index size for `analyticsevents`  
