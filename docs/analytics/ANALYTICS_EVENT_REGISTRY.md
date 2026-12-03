# Analytics Event Registry

Central taxonomy for SparesX first-party analytics.  
Implementation: `src/lib/fp-analytics/registry.ts`

**Schema version:** `1`  
**Naming:** `snake_case` verb_object  

Only events supported by real SparesX functionality are listed. Order/payment completion events are omitted (not verifiable on-platform).

---

## Common envelope

| Field | Source | Notes |
|-------|--------|-------|
| `eventId` | Client UUID / server UUID | Unique; dedupe key |
| `type` | Registry | Required |
| `schemaVersion` | Const `1` | |
| `ts` | Client ms epoch | Clamped to ±24h of server time |
| `receivedAt` | Server | |
| `visitorId` | Cookie | Server authoritative |
| `sessionId` | Cookie | Server authoritative |
| `userId` | Server session only | Optional |
| `path` | Client | Normalized route |
| `entityId` | Client/server | Product/request/user id when relevant |
| `channel` | Attribution | |
| `referrerHost` | Attribution | |
| `utm*` | Attribution | |
| `device` | UA parse | mobile\|desktop\|tablet\|unknown |
| `browser` / `os` | UA parse | Families only |
| `country` / `region` | Vercel geo headers if present | Coarse; never GPS |
| `meta` | Allowlist per type | Bounded |

---

## Navigation

| Type | Origin | Meta allowlist |
|------|--------|----------------|
| `page_view` | Client | `title?`, `entityType?` |
| `session_start` | Client | `landingPath`, `isNewVisitor` |
| `engaged_session` | Client | `engagedMs` |
| `session_activity` | Client (sparse) | `engagedMsDelta` |

**Page-view rules:** Fire on initial load + App Router path change. Ignore hash-only and irrelevant query churn. Treat meaningful search/filter query changes as page_view with normalized path `/products` + meta flags. Exclude `/admin/*`, `/api/*`, static assets.

## Product

| Type | Origin | Meta |
|------|--------|------|
| `product_impression` | Client IO | `list?`, `position?` |
| `product_view` | Client (session-deduped) + optional legacy SSR MarketplaceEvent | `brand?`, `partType?` |
| `product_share` | Client | `method?` |
| `product_contact_click` | Client | `surface?` |
| `product_whatsapp_click` | Client | `surface?` |
| `product_message_click` | Client | `surface?` |
| `product_favourite` / `product_unfavourite` | Client/server | |
| `product_listing_created` | Server | |
| `product_listing_published` | Server | |
| `product_listing_sold` | Server | Also MarketplaceEvent `listing_sold` |

## Requests

| Type | Origin |
|------|--------|
| `request_impression` | Client IO |
| `request_view` | Client |
| `request_created` | Server |
| `request_contact_click` | Client |
| `request_response` | Server (when technician responds — if measurable) |
| `request_fulfilled` | Server (status change) |

## Search & discovery

| Type | Origin | Meta |
|------|--------|------|
| `search_performed` | Client (committed) / server | `q`, `resultCount`, `brand?`, `partType?` |
| `search_result_click` | Client | `productId`, `position?` |
| `search_no_results` | Client/server | `q` |
| `category_view` | Client | `category` |
| `filter_applied` | Client | `filters` (bounded keys) |
| `sort_applied` | Client | `sort` |

Do not record keystrokes. Redact emails/phones in `q`.

## User conversion

| Type | Origin |
|------|--------|
| `registration_started` | Client |
| `registration_completed` | Server |
| `login_completed` | Server |
| `phone_verification_completed` | Server |
| `conversation_started` | Server (maps from chat create) |
| `first_listing_created` | Server |
| `first_request_created` | Server |

## Marketplace engagement

| Type | Origin |
|------|--------|
| `seller_profile_view` | Client |
| `buyer_enquiry` | Server (confirmed chat/WA request create) |
| `listing_reported` | Server |

**Explicitly not implemented:** `order_created`, `order_completed` (no verified order pipeline).

---

## Deduplication

| Event | Rule |
|-------|------|
| All | Unique `eventId` |
| `product_view` | One per visitor+product per session (client); server may drop dupes via soft key in meta |
| `product_impression` | One per visitor+product+list context per page lifetime |
| `page_view` | One per normalized path token until path changes |
| Promo ads | Separate AdEvent pipeline (unchanged) |

---

## Double-count prevention

- Client must not emit authoritative `*_completed` / `*_sold` / `conversation_started`.  
- Server `trackServerEvent` is the only writer for those types.  
- Legacy `MarketplaceEvent` remains for seller UI; admin rollups use `AnalyticsEvent`.
