# SparesX First-Party Analytics — Architecture

**Status:** Implementation design (2026-12-03)  
**Related:** [ANALYTICS_AUDIT.md](./ANALYTICS_AUDIT.md), [ANALYTICS_EVENT_REGISTRY.md](./ANALYTICS_EVENT_REGISTRY.md), [ANALYTICS_METRIC_DEFINITIONS.md](./ANALYTICS_METRIC_DEFINITIONS.md)

---

## Goals

Unify discovery → navigation → listing engagement → seller contact → growth measurement in a **first-party**, **batched**, **non-blocking** system that never breaks the marketplace if analytics fails.

## Non-goals

- Third-party analytics SDKs  
- Redis / queues / paid warehouses (without approval)  
- Fingerprinting, raw IP storage, GPS  
- Invented historical unique viewers / traffic sources  

---

## High-level diagram

```text
┌──────────── Client (marketplace) ────────────┐
│  PageViewTracker · ImpressionObserver        │
│  Interaction helpers · session/visitor state │
│  In-memory queue → batch flush (beacon)      │
└───────────────────┬──────────────────────────┘
                    │ POST /api/analytics/events
                    ▼
┌──────────── Ingestion (edge/serverless) ─────┐
│  size/rate limits · bot filter · validate    │
│  eventId dedupe · strip PII · bulkWrite      │
│  bind visitor cookie (never trust client uid)│
└───────────────────┬──────────────────────────┘
                    ▼
          AnalyticsEvent (raw, TTL 30d)
                    │
        cron /api/cron/analytics-aggregate
                    ▼
   AnalyticsDaily · AnalyticsProductDaily ·
   AnalyticsSearchDaily · AnalyticsCheckpoint
                    │
                    ▼
        /api/admin/analytics/*  →  /admin/analytics
```

**Parallel legacy (preserved):**
- `SiteVisit` — unique browsers / UTC day (VisitBeacon)  
- `MarketplaceEvent` — seller funnel + demand gaps  
- `AdEvent` / `AdDailyStat` — promo ads (unchanged)

---

## Design principles → implementation

| Principle | Implementation |
|-----------|----------------|
| Async non-blocking | Client beacon; server try/catch; marketplace continues on failure |
| Batched client | Queue 10–25 events; flush 25s or on size/visibility/pagehide |
| Batched DB | `insertMany` / `bulkWrite` ordered:false |
| No render blocking | Tracker is client-only; no analytics await in RSC data path for new events |
| Pre-aggregated reports | Daily rollups; recent window may scan raw ≤48h |
| Exact uniques | Daily exact via aggregation `$group`; multi-day exact only within raw retention |
| Admin exclusion | Skip `/admin/*`, `/api/*`, static assets from public events |
| Authoritative conversions | Server-only events (listing_sold, registration_completed, …) |
| Failure isolation | Ingest errors → 4xx/5xx for batch; never throw into product APIs |

---

## Visitor & session

| Concept | Mechanism |
|---------|-----------|
| Visitor ID | Existing httpOnly `sparesx_vid` (32-hex). Client never invents authoritative ID for server trust — ingest reads cookie. Client may hold a mirror in memory for event payloads. |
| Session ID | `sparesx_asid` cookie (httpOnly) + inactivity **30 minutes**. Rotated on expiry. |
| New vs returning | Returning if `sparesx_vid` existed before this session’s first event |
| Auth link | On authenticated requests, server may attach `userId` from session cookie — **never** from client body |
| Definition caveat | Unique visitors = identifiable browsers/devices, not unique humans |

---

## Attribution

Stored on `session_start` and copied onto subsequent events in-session (client), validated/normalized server-side:

- `channel`: organic_search | social | messaging | paid | referral | email | direct | internal | other  
- `referrerHost`, `landingPath`  
- `utmSource|Medium|Campaign|Content|Term`  
- `firstTouchChannel`, `sessionChannel`, `lastNonDirectChannel`

Rules:
- Internal navigations do **not** overwrite session acquisition.  
- No referrer → `direct` (not WhatsApp/Google).  
- Do not claim organic keywords from Referer.  
- Strip sensitive query params before storing paths.

Classifier: `src/lib/fp-analytics/attribution.ts` (extensible host maps).

---

## Collections (minimal set)

### 1. `AnalyticsEvent` (raw)
Compact allowlisted fields + `eventId` (client UUID) unique index. TTL **30 days** on `createdAt`.

### 2. `AnalyticsDaily`
One doc per **IST calendar day** (align promo reporting; display Asia/Kolkata). Counters: pageViews, sessions, engagedSessions, productViews, impressions, contacts, registrations, listings, requests, byChannel, byDevice. Unique visitor counts stored as **daily exact** integers (from distinct visitorIds that day).

### 3. `AnalyticsProductDaily`
Per IST day + productId: impressions, views, uniqueViewers, contactClicks, whatsappClicks, messageClicks, favourites.

### 4. `AnalyticsSearchDaily`
Per IST day + normalized query key: searches, uniqueSearchers, zeroResults, resultClicks, contacts.

### 5. `AnalyticsCheckpoint`
Aggregation watermarks + health counters (accepted/rejected/dupes/bots).

**Not using Mongo time-series collections** — need flexible unique indexes, dedupe, and mixed update patterns; standard collections fit better (see audit).

---

## Ingestion endpoint

`POST /api/analytics/events`

- Max body ~32KB; max 25 events  
- Rate limit per visitor/IP bucket (reuse `RateLimitBucket` pattern if present)  
- Validate against registry  
- Reject unknown types / oversized meta  
- Dedupe `eventId` (unique index → ignore 11000)  
- Bot UA → count as filtered, do not inflate rollup-bound metrics  
- Respond `{ ok, accepted, rejected, duplicates }`  

**Persistence:** await `insertMany` before returning success (Vercel serverless-safe).

---

## Aggregation

`GET /api/cron/analytics-aggregate` with `Authorization: Bearer CRON_SECRET`

- Daily schedule (vercel.json), e.g. `15 4 * * *`  
- Process events since checkpoint in bounded batches  
- Idempotent: rollups use `$inc` from event deltas **or** recompute day from raw if flagged  
- Preferred: checkpoint cursor on `_id`/`createdAt`; per-day recompute for days touched (simpler correctness for v1)  
- Late events within retention: recompute affected IST days  
- Overlap lock via checkpoint `runningUntil`

Recent dashboard freshness: for “today” / last hours, query raw events with tight time bounds + cache headers (30–60s) for realtime tab.

---

## Reporting APIs (admin-only)

| Route | Purpose |
|-------|---------|
| `/api/admin/analytics/overview` | KPI cards + trends |
| `/api/admin/analytics/audience` | DAU/WAU/MAU, devices, geo |
| `/api/admin/analytics/acquisition` | Channels, referrers, campaigns |
| `/api/admin/analytics/products` | Paginated product table |
| `/api/admin/analytics/products/[id]` | Listing detail |
| `/api/admin/analytics/requests` | Request intelligence |
| `/api/admin/analytics/search` | Search intelligence |
| `/api/admin/analytics/engagement` | Session engagement |
| `/api/admin/analytics/conversions` | Funnels |
| `/api/admin/analytics/realtime` | Last 30 minutes (cached) |
| `/api/admin/analytics/health` | Data quality |
| `/api/admin/analytics/export` | CSV |

All require existing admin auth. Timestamps stored UTC; range UI defaults to Asia/Kolkata day boundaries.

---

## Client instrumentation

| Component | Role |
|-----------|------|
| `FpAnalyticsProvider` | Queue, flush, session/attribution bootstrap |
| `PageViewTracker` | App Router path changes (deduped) |
| `trackFpEvent()` | Imperative API for clicks |
| `useProductImpressions` | Shared IO batcher |

Mounted from marketplace `AppShell` only (not admin chrome). VisitBeacon remains for `SiteVisit` continuity.

---

## Bridge with legacy MarketplaceEvent

| Event | New AnalyticsEvent | MarketplaceEvent |
|-------|--------------------|------------------|
| product_view (client, session-deduped) | Yes | Keep SSR emit for seller UI continuity (document dual stream); Phase-6 may gate SSR behind flag |
| search | Client committed search | Keep server emit; prefer single path over time |
| chat_start, whatsapp_*, listing_sold, request_created, rating_created | Server `trackServerEvent` | Keep existing `trackMarketplaceEvent` |
| page_view, impressions, contact clicks | New only | — |

Admin Analytics prefers **Analytics\*** rollups. Seller dashboard remains on MarketplaceEvent until a dedicated migration.

---

## Retention

| Data | Default |
|------|---------|
| AnalyticsEvent | 30 days TTL |
| Hourly (if added) | 30 days |
| Daily rollups | 24 months (no TTL initially; optional TTL later) |
| SiteVisit | 400 days (existing) |
| MarketplaceEvent | 180 days (existing) |
| AdEvent | 30 days (existing) |
| AdDailyStat | Indefinite (existing) |

Rollups must complete before raw TTL eligibility — aggregation cron runs daily well inside 30d window; checkpoint health alerts if lag > 24h.

---

## Environment variables

| Var | Purpose |
|-----|---------|
| `CRON_SECRET` | Existing — aggregation cron |
| `FP_ANALYTICS_ENABLED` | Soft kill switch (default on) |
| `FP_ANALYTICS_SAMPLE_RATE` | Optional 0–1 sampling (default 1) |
| `FP_ANALYTICS_ADMIN_EXCLUSION` | Default true |

No new paid services.

---

## Security & privacy

- Public ingest: validate, rate limit, ignore client `userId`  
- No phones/emails/message bodies in meta allowlists  
- No raw IP persistence  
- Sanitize search strings (strip emails/phones)  
- XSS-safe rendering of referrers/queries in admin  
- Privacy policy update required before production expand (owner approval) — DPDP/consent note in implementation report  

---

## Rollback

1. Set `FP_ANALYTICS_ENABLED=false`  
2. Remove/disable cron path  
3. Leave collections in place (non-destructive)  
4. Legacy VisitBeacon + MarketplaceEvent + ads continue unchanged  

---

## Future scale

- Approximate multi-year uniques via sketches if retention expands  
- Optional separate analytics Mongo DB  
- Hourly rollups if cron frequency allows  
- Consent-mode gating when CMP is added  
