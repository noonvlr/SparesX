# Analytics Implementation Report

**Date:** 2026-12-03  
**Constraints honored:** Local work only — **no GitHub push**, **no Vercel deploy**, **no production DB mutation / destructive migration**.

---

## 1. Existing tracking findings

See [ANALYTICS_AUDIT.md](./ANALYTICS_AUDIT.md). Summary: first-party `SiteVisit`, `MarketplaceEvent`, promo `AdEvent`/`AdDailyStat`; no GA/Vercel Analytics; product views inflated; no sessions/attribution/page views.

## 2. Problems identified and corrected

| Problem | Fix |
|---------|-----|
| No SPA page views | `PageViewTracker` + batched ingest |
| No sessions / attribution | `sparesx_asid`, UTM/referrer classifier |
| No impressions | Shared IntersectionObserver (≥50% / 1s) on `ProductCard` |
| Contact clicks undercounted | ContactSheet + PDP WhatsApp/chat FP events |
| No admin BI studio | `/admin/analytics` with Overview → Data Quality |
| Per-event client HTTP risk | Client queue + bulk insert |
| No rollups | Daily aggregation cron + checkpoint |
| Chart library sprawl | Reused custom SVG/CSS charts (no recharts) |

## 3. New capabilities

- Batched first-party event stream (`AnalyticsEvent`, 30d TTL)
- Daily / product / search rollups
- Admin Analytics hub (IST days, presets, CSV export, realtime, health)
- Server authoritative events (`registration_completed`, favourites, …)
- Kill switch `FP_ANALYTICS_ENABLED`
- Bot filtering + eventId dedupe + path exclusion

## 4. Reused components

Visit cookies/`isLikelyBot`, VisitBeacon, MarketplaceEvent (seller), AdDailyStat patterns, AdminShell/nav, PromoDailyChart-style SVG, CRON_SECRET cron auth, Rate-limit ideas.

## 5. Files created / modified (high level)

**Docs:** `docs/analytics/ANALYTICS_*.md` (audit, architecture, registry, metrics, performance, this report)

**Library:** `src/lib/fp-analytics/*` (config, registry, attribution, device, time, sanitize, validate, ingest, serverTrack, aggregate, rollup, report, reportRange)

**Models:** `AnalyticsEvent`, `AnalyticsDaily`, `AnalyticsProductDaily`, `AnalyticsSearchDaily`, `AnalyticsCheckpoint`

**Client:** `fpTracker`, `FpAnalyticsProvider`, `PageViewTracker`, `ProductImpressionObserver`

**APIs:** `/api/analytics/events`, `/api/cron/analytics-aggregate`, `/api/admin/analytics/{overview,audience,acquisition,products,search,realtime,health,export}`

**Admin UI:** `/admin/analytics` + panels/charts/shared

**Instrumentation:** AppShell (marketplace), ProductCard, ContactSheet, ProductDetail, ShareListing, register, saved APIs

**Config:** `vercel.json` cron; `cookieNames` `sparesx_asid`; admin nav

**Tests:** `tests/unit/fpAnalytics*.test.ts` (31 passing)

## 6. Collections & indexes

| Collection | Key indexes |
|------------|-------------|
| AnalyticsEvent | unique `eventId`; type+createdAt; visitor+createdAt; entity+type+createdAt; TTL 30d |
| AnalyticsDaily | unique `day` |
| AnalyticsProductDaily | unique `{day,productId}` |
| AnalyticsSearchDaily | unique `{day,queryKey}` |
| AnalyticsCheckpoint | unique `key` |

Legacy collections untouched.

## 7. Historical migration

**None destructive.** Legacy metrics remain. New dimensions start at upgrade go-live. Do not invent unique viewers from old `MarketplaceEvent` totals.

## 8. Dashboard routes

- UI: `/admin/analytics` (tabs: Overview, Audience, Acquisition, Products, Search, Real-time, Data Quality)
- Note: Engagement & Conversions tabs from the full brief are **deferred** — engagement KPIs appear on Overview/Audience; session-scoped funnels need more mature event volume (documented in metrics).

## 9. Test results

```
npx tsx --test tests/unit/fpAnalytics*.test.ts
→ 31 pass / 0 fail
```

## 10. Performance

See [ANALYTICS_PERFORMANCE_REPORT.md](./ANALYTICS_PERFORMANCE_REPORT.md).

## 11. Estimated monthly infra (order of magnitude)

At ~1k daily visitors: low tens of MB raw retention, ~2k ingest invocations/day, one aggregation cron/day. No new paid SaaS. Redis not required.

## 12. Security & privacy

- Admin reports behind `requireAdmin`
- Ingest ignores client `userId`
- Meta allowlists; search redaction; no raw IP store; no message bodies
- Privacy policy should be updated by owner before production messaging expands (DPDP/consent) — **flagged for approval**

## 13. Known limitations

- Dual product_view streams during transition (SSR MarketplaceEvent + client FP session-deduped)
- Search still also emitted from legacy SSR/API paths
- Multi-day unique visitors outside raw retention: sum-of-dailies upper bound (UI discloses)
- Engagement/Conversions studio tabs not fully built
- Request impressions/views not fully wired on request boards
- In-memory ingest rate limit is best-effort on serverless
- Admin VisitBeacon still counts admin browsers in SiteVisit (FP page views excluded)

## 14. Deployment configuration (when approved)

1. Ensure `MONGODB_URI`, `CRON_SECRET`
2. Optional: `FP_ANALYTICS_ENABLED`, `FP_ANALYTICS_SAMPLE_RATE`
3. Deploy with updated `vercel.json` cron
4. After deploy: hit `/api/cron/analytics-aggregate?days=3` once with bearer secret
5. Open `/admin/analytics` as admin

## 15. Manual verification

1. `npm run dev` as admin → `/admin/analytics`
2. Browse marketplace → Network: batched `/api/analytics/events`
3. Trigger aggregation cron locally
4. Confirm Overview KPIs / Data Quality last success
5. Export CSV
6. Confirm listing create / contact still works if analytics killed (`FP_ANALYTICS_ENABLED=false`)

## 16. Recommended next improvements

1. Add Engagement + Conversions tabs with true session funnels  
2. Gate or remove SSR `MarketplaceEvent` product_view once seller UI reads FP rollups  
3. Instrument request board impressions  
4. Client `search_performed` on committed ProductFilters navigate (complement SSR)  
5. Consent/opt-out UI + privacy copy approval  
6. Measure production p95 ingest & aggregation  

## Rollback

Set `FP_ANALYTICS_ENABLED=false`; disable cron; leave collections; legacy VisitBeacon + MarketplaceEvent + ads continue.
