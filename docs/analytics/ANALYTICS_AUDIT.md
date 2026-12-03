# SparesX Analytics Audit

**Date:** 2026-12-03  
**Scope:** First-party visitor, marketplace funnel, promo ads, admin reporting, privacy, cron, and cost posture.  
**Constraint:** No production DB changes, no GitHub push, no Vercel deploy during this workstream.

---

## Executive summary

SparesX already has **three first-party analytics pipelines** and **no third-party web analytics SDK** (no Google Analytics, Vercel Analytics, Plausible, Mixpanel, PostHog, or Segment).

| Pipeline | Strength | Weakness |
|----------|----------|----------|
| Unique visitors (`SiteVisit` + VisitBeacon) | Dedupe + bot filter + cheap upsert | No page, session, referrer, or UTM |
| Marketplace funnel (`MarketplaceEvent`) | Useful seller/demand signals | Per-event inserts; no session/visitor; no bot filter on views/search; dual search paths |
| Promo ads (`AdEvent` + `AdDailyStat`) | Best pattern to reuse (IO, beacon, dedupe, rollups) | Ads-only; IST day vs UTC elsewhere |

**Recommendation:** Upgrade into a unified first-party system that **preserves** `SiteVisit`, `MarketplaceEvent` (seller/demand), and `AdDailyStat`, while adding rich event taxonomy, sessions/attribution, batched ingestion, daily rollups, and an admin Analytics studio at `/admin/analytics`.

---

## Verified stack

| Layer | Actual |
|-------|--------|
| Framework | Next.js **16.1.3** App Router, React **19.2.3**, TypeScript |
| DB | MongoDB via Mongoose **9.1.5**; DB name `MONGODB_DB_NAME` \|\| `sparesx` |
| Deploy | Vercel (`vercel.json`, region `bom1`) |
| Charts | Custom CSS MiniBars + SVG `PromoDailyChart` — **no** recharts/chart.js |
| Redis | Present (`ioredis`) for Socket.IO adapter only — **do not** require Redis for analytics |
| Cron | Two daily jobs (03:00 / 03:30 UTC) — cleanup only; **no** analytics aggregation |
| Observability | Optional `@sentry/nextjs` (errors; `sendDefaultPii: false`) |
| Auth | Cookie JWT session + refresh; admin gated in middleware |

---

## 1. What is currently being tracked?

### Unique visitors
- One anonymous browser per **UTC day**
- Cookie `sparesx_vid` (32-hex) + day cookie `sparesx_vday`
- Client `sessionStorage` day mark reduces duplicate POSTs

### Marketplace funnel (`MarketplaceEvent`)
| Event | Source |
|-------|--------|
| `search` / `search_zero_results` | `/products` RSC + `GET /api/products` |
| `product_view` | Product PDP RSC only (`/product/[slug]`) |
| `chat_start` | New conversation create |
| `whatsapp_request` / `whatsapp_approved` | WhatsApp connect APIs |
| `request_created` | Request create API |
| `listing_sold` | Mark sold / bulk / approved-delete path |
| `rating_created` | Ratings API |

### Promo ads
- Impressions (IntersectionObserver ≥50% for ~1s) and clicks
- Daily rollups with CTR by campaign / placement / device (IST day)

### Other
- `SiteSettings.lifetimeSoldListings` (monotonic sold counter)
- Admin live Mongo counts (users, products, requests, support, chat)
- Seller trust counters on User (behavioral, not page analytics)
- Outbound UTM on promo click redirects only (`utm_source=sparesx`)

### Not tracked today
- Page views / SPA navigations  
- Sessions, duration, entry/exit  
- Referrer / acquisition channel / inbound UTM  
- Product impressions (card visibility)  
- Request views  
- ContactSheet opens; WhatsApp opens when already unlocked  
- Device/geo beyond promo desktop/mobile  
- Registration/login funnels as analytics events  
- Consent banner / CMP / opt-out UI  

---

## 2. Where and how is tracking performed?

### Unique visitors
| File | Role |
|------|------|
| `src/components/analytics/VisitBeacon.tsx` | Client POST on mount |
| `src/components/shell/AppShell.tsx` | Mounts VisitBeacon (marketplace + admin) |
| `src/app/api/analytics/visit/route.ts` | Cookie + upsert |
| `src/lib/analytics/visits.ts` | `recordVisit` / `getUniqueVisitorStats` |
| `src/lib/analytics/visitRules.ts` | UTC day, bot UA, retention |
| `src/lib/models/SiteVisit.ts` | Schema + TTL 400 days |

### Marketplace events
| File | Role |
|------|------|
| `src/lib/analytics/events.ts` | Fire-and-forget `MarketplaceEvent.create` |
| `src/lib/models/MarketplaceEvent.ts` | Schema + TTL 180 days |
| PDP / products page / APIs listed above | Emitters |
| `src/app/api/technician/analytics/route.ts` | Seller rollup |
| `src/app/technician/dashboard/_components/SellerAnalytics.tsx` | Seller UI |

### Promo
| File | Role |
|------|------|
| `src/lib/ads/clientTracking.ts` | sessionStorage sid + `sendBeacon` |
| `src/lib/ads/tracking.ts` | Dedupe + event + `$inc` rollup |
| `src/components/promo/PromoSlot.tsx` | IO impression |
| `src/app/api/promos/events/route.ts` | Batch ingest |
| `src/lib/models/AdEvent.ts`, `AdDailyStat.ts` | Storage |
| `src/app/admin/ads/analytics/page.tsx` | Admin UI |

### Middleware
`src/middleware.ts` — auth gates only; **no** analytics.

### Contact / WhatsApp
`ContactSheet.tsx` has **no** analytics. Engagement inferred only when connect/chat APIs create new records.

---

## 3. Which metrics are accurate or unreliable?

| Metric | Assessment |
|--------|------------|
| Unique visitors / day | **Reliable** (unique index + cookies + bot filter) |
| Unique visitors 7/30/all | **Reliable** within TTL; multi-device ≠ unique humans |
| Promo impressions/clicks/CTR | **Reliable** for non-bot; IST day buckets |
| Seller listing “views” | **Inflated** — every SSR PDP render; no session dedupe; no bot filter |
| Search counts | **Unreliable volume** — RSC + API can double; no bot filter |
| WhatsApp engagement | **Undercounts** unlocked opens; **overinterprets** connect requests as “clicks” |
| Lifetime sold | **Reliable** for platform counter; not a conversion funnel |
| Admin entity counts | **Live snapshots**, not historical time series |

---

## 4. Are page views or product views being duplicated?

- **Page views:** Not implemented → N/A.
- **Product views:** One intentional source (PDP RSC). API `GET /api/products/[id]` deliberately skips views. Still duplicates on refresh, Strict Mode double-mount in dev, crawlers, and shared SSR without session key.
- **Search:** Can duplicate when both `/products` SSR and `/api/products` fire for the same user action.

---

## 5. Are bots and crawlers inflating metrics?

- Visits: UA filter (`isLikelyBot`) — good.
- Promo rollups: bots recorded on `AdEvent` but excluded from `AdDailyStat` — good.
- Marketplace `product_view` / `search`: **no bot filter** — crawlers inflate seller and demand metrics.
- Empty UA is **not** treated as bot for visits.

---

## 6. Are database writes performed for every individual event?

**Yes** for `MarketplaceEvent` and `AdEvent` (promo then also `$inc` daily rollup).  
Visits use **one upsert per browser per day**.

High crawl/refresh traffic → write amplification on PDP and search.

---

## 7. Are analytics operations delaying normal application requests?

Mostly **no**:
- Marketplace: `void trackMarketplaceEvent(...)` + try/catch  
- Visits: keepalive fetch; server awaits upsert but only once/day/browser  
- Promo: beacon + async API  

Failures are logged and swallowed. Marketplace still does a full Mongo insert per call (cheap but not free). Promo rate limits may 429 (drop events, not page).

---

## 8. Are there redundant tracking implementations?

- Search: SSR page + products API  
- Admin dashboard vs reports: share `/api/admin/dashboard` visitor stats  
- Promo has its own client beacon stack (good pattern; should share primitives with marketplace FP analytics)  
- No GA + first-party double counting (GA absent)

---

## 9. Can existing historical data be preserved?

| Collection | Action |
|------------|--------|
| `SiteVisit` | **Preserve** — continue as unique-visitor backbone (within 400d TTL) |
| `MarketplaceEvent` | **Preserve** — keep feeding seller analytics + demand gaps; TTL 180d |
| `AdDailyStat` | **Preserve** — durable promo rollups; no TTL |
| `AdEvent` | Optional; TTL 30d |
| `SiteSettings.lifetimeSoldListings` | **Preserve** |

Do **not** invent unique viewers, impressions, or traffic sources from legacy totals.  
New dimensions start at **upgrade go-live date**.

---

## 10. What can be reused?

| Asset | Reuse |
|-------|-------|
| `isLikelyBot` / visit cookies | Extend for sessions + ingestion |
| VisitBeacon pattern | Evolve into batched FP tracker |
| Promo `sendBeacon` + batch ingest | Template for `/api/analytics/events` |
| Promo IntersectionObserver (50%/1s) | Product/request impressions |
| `AdDailyStat` incremental `$inc` | Daily marketplace rollups |
| Custom SVG / MiniBars charts | Admin Analytics charts (no new chart lib) |
| AdminShell + `ADMIN_NAV_GROUPS` | Add Analytics nav item |
| Cron `CRON_SECRET` pattern | Aggregation + retention jobs |
| Seller `MarketplaceEvent` aggregations | Keep for technician dashboard |

---

## 11. Database / compute / bandwidth implications (current)

| Factor | Impact |
|--------|--------|
| `product_view` + `search` inserts | Dominant write cost under crawl/refresh |
| Promo dual-write | Bounded by rate limits + TTL |
| Visit upserts | Cheap |
| No aggregation cron | Admin reports scan / distinct live |
| Third-party analytics bill | None |
| Client JS | VisitBeacon tiny; promo tracker small |

Adding a unified system must **batch client events**, **bulk insert**, and **pre-aggregate** so dashboard reads do not scan raw events for long ranges.

---

## Collections & indexes (current)

### `SiteVisit`
- `{ visitorKey, day }` unique; `{ day }`; TTL `createdAt` 400d

### `MarketplaceEvent`
- `type`; `day`; `{ type, day }`; `{ brand, partType, day }`; `{ productId }`; TTL 180d

### `AdEvent`
- unique `dedupeKey`; `campaignId`; TTL 30d

### `AdDailyStat`
- unique `{ istDate, campaignId, placementKey, device }`; campaign/placement + date indexes; **no TTL**

### Product / Request models
- **No** `viewCount` / impression fields

---

## Admin surfaces today

| Route | Content |
|-------|---------|
| `/admin/dashboard` | Counts + visitor series |
| `/admin/reports` | Unique visitors + MiniBars |
| `/admin/ads`, `/admin/ads/analytics` | Promo rollups |
| `/technician/dashboard` | Per-listing views/chats/WA from `MarketplaceEvent` |

No YouTube-Studio-style marketplace Analytics section yet.

---

## Privacy & consent

- Privacy page covers cookies, usage analytics, and first-party promo measurement.
- Consent model: use of platform (no CMP / opt-out UI found).
- No raw IP stored for visits/promo analytics.
- Policy mentions “login history” — **no matching analytics implementation found** (policy ahead of code).
- CSP Report-Only allows Google tag domains (future ads/GIS), not an active GA install.
- Indian DPDP implications: flag privacy-policy update for owner approval when expanding event taxonomy / retention (see architecture doc).

---

## Cron / scheduling

```json
"/api/cron/cleanup-sold-products"     → "0 3 * * *"
"/api/cron/cleanup-expired-requests"  → "30 3 * * *"
```

Hobby/Pro Vercel cron cadence: daily is safe. Do **not** assume sub-hourly crons. Prefer **daily rollup cron** + **bounded on-demand aggregates** for last 24–48h freshness.

---

## Audit Q&A (mandatory eleven)

1. **Tracked?** Unique daily visitors; marketplace funnel events; promo impressions/clicks; lifetime sold; live admin counts.  
2. **Where?** Mongo collections above; VisitBeacon; server fire-and-forget; promo beacon; admin/seller UIs.  
3. **Accuracy?** Visits & promo good; product_view/search inflated; WA incomplete.  
4. **Duplicates?** Visits mitigated; marketplace views/search weak; promo 30-min dedupe.  
5. **Bots?** Visits + promo yes; marketplace views/search no.  
6. **Per-event writes?** Yes for marketplace + promo raw events.  
7. **Blocking?** Intentionally non-blocking; marketplace still awaits insert inside voided promise.  
8. **Redundancy?** Search dual path; chart/reporting overlap; no third-party overlap.  
9. **Historical?** Preserve SiteVisit, MarketplaceEvent, AdDailyStat, lifetime sold.  
10. **Reuse?** Visit rules, promo batch/IO/rollup, custom charts, admin shell, cron auth.  
11. **Cost?** Mongo writes dominate; no SaaS analytics fee; adding FP system must batch + roll up.

---

## Problems to correct in the upgrade

1. No true page-view / SPA navigation tracking.  
2. No sessions, attribution, or UTM capture.  
3. Product views not session-deduped or bot-filtered.  
4. Search double-emission risk.  
5. No product/request impressions.  
6. Contact actions incomplete (unlocked WA / ContactSheet).  
7. No incremental site-wide aggregation for admin BI.  
8. UTC vs IST inconsistency across subsystems (document + standardize reporting TZ to Asia/Kolkata display with UTC storage).  
9. VisitBeacon also fires on admin shell (admin traffic mixed into “marketplace” uniques unless filtered).  
10. No data-quality / freshness panel.

---

## Go-forward principles (from this audit)

- **Integrate, don’t rip out** reliable visit + marketplace + promo systems.  
- **Authoritative business events** stay server-side; client tracks navigation/impressions/interactions.  
- **Prevent double-counting** between new `AnalyticsEvent` stream and `MarketplaceEvent` where both exist (bridge with explicit rules).  
- **Batch everything** on the client; bulk write on the server; roll up daily.  
- **Charts:** keep first-party SVG/CSS; do not add recharts without approval.  
- **No Redis requirement** for analytics.  
- **No GitHub push / no Vercel deploy / no production DB migration** in this workstream until explicitly approved.
