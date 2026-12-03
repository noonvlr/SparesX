# Analytics Metric Definitions

Reporting timezone display: **Asia/Kolkata**.  
Storage timestamps: **UTC**.  
Daily buckets for new rollups: **IST calendar date** `YYYY-MM-DD`.

Unique visitors represent **browsers/devices with a stable first-party ID**, not unique humans.

When data is insufficient or outside retention, UI shows **Unavailable** — never a misleading zero pretending to be measured.

---

## Traffic & audience

| Metric | Definition |
|--------|------------|
| Unique visitors | Distinct `visitorId` in range (exact within raw retention / daily rollups) |
| New visitors | Sessions with `isNewVisitor=true` on `session_start` |
| Returning visitors | Sessions with existing visitor cookie |
| Sessions | Distinct `sessionId` with ≥1 `page_view` or `session_start` |
| Engaged session | Session with ≥10s engaged time **or** ≥2 page views **or** ≥1 product_view |
| Engagement rate | Engaged sessions / sessions |
| Avg session duration | Mean (last activity − session start) for sessions in range |
| Avg engagement time | Mean summed visible+active time (no background tabs) |
| Pages / session | page_view count / sessions |
| DAU / WAU / MAU | Distinct visitorId per IST day / rolling 7 / rolling 28–30 |

## Product

| Metric | Definition |
|--------|------------|
| Impression | Card ≥50% visible for ~1s (IO); deduped per list context |
| Product view | Detail page view; ≤1 per visitor+product+session |
| Unique viewers | Distinct visitorId with product_view (daily exact; multi-day exact only in retention) |
| Contact click | product_contact_click / whatsapp / message |
| Confirmed enquiry | Server `buyer_enquiry` or `conversation_started` / new whatsapp_request |
| Imp → view CTR | views / impressions |
| View → contact | contact clicks / views |
| View → enquiry | confirmed enquiries / views |

WhatsApp button click ≠ confirmed conversation ≠ sale.

## Search

| Metric | Definition |
|--------|------------|
| Search | Committed query (submit / debounced navigate), not keystrokes |
| Zero-result search | resultCount = 0 |
| Search CTR | result clicks / searches with results |
| Supply gap | High search/request volume vs low live listings (reuses demand-gap ideas) |

## Funnels

Stages must share the same visitor/session/account/listing per funnel definition.  
Do not divide unrelated totals.  
Compare to previous equal-length period when enabled.

### Buyer (session-scoped)
Marketplace visit → search/category → product_view → contact_click → confirmed enquiry

### Seller (account-scoped)
Registration → phone verification → first listing → published → first enquiry → listing_sold

### Request
Created → viewed → first response → fulfilled

## Legacy compatibility

| Legacy | Mapping |
|--------|---------|
| SiteVisit daily uniques | Continues; Overview may show alongside FP uniques during transition |
| MarketplaceEvent product_view | Seller UI; may exceed FP session-deduped views |
| AdDailyStat | Promo-only; not mixed into organic product impressions |
