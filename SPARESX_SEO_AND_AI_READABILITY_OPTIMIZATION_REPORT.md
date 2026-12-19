# SparesX SEO and AI Readability Optimization Report

Date: 20 December 2026  
Scope: production audit of https://www.sparesx.com plus implementation in this repository.  
This report does **not** claim improved Google rankings, indexing, or Lighthouse scores. Those were not re-measured after deployment.

## 1. Executive summary

SparesX already had a working App Router catalog, robots.txt, sitemap, JSON-LD, listing-condition assistant, WhatsApp/chat contact gates, and an AI-readable layer (`/llms.txt`, Markdown negotiation, MCP). The production audit confirmed the remaining gaps: weak homepage commercial copy, thin `/parts` coverage gated on model leaves, raw slug labels, awkward auto titles, seller contact details leaking into public descriptions and metadata, a robots prefix collision, and a large homepage banner above marketplace stats.

This change set fixes those items without regenerating product slugs, without bulk-rewriting stored listing text, and without adding paid AI or advertising scripts. Public pages now sanitise contact details. Existing original descriptions remain in MongoDB. A dry-run review script is included for later owner-led cleanup.

## 2. Initial audit findings

Verified against production on 20 December 2026 before code changes:

| Finding | Production evidence |
| --- | --- |
| Homepage H1 | “Mobile spare parts, built for technicians.” |
| Homepage title | “SparesX — Mobile Spare Parts Marketplace for Technicians” |
| Featured titles | “Mi Redmi 13c 5g — Mobile Mobile”, “Apple iPhone 12 — Mobile Camera”, “Samsung Galaxy S22 Plus 5G — Mobile Motherboard” |
| `/parts` hubs | Only `mobile-charging-port`, `mobile-display`, `mobile-motherboard`, shown as raw slugs |
| Inventory vs hubs | Homepage showed Motherboard 25, Camera full set 19, Battery 11, Mobile 11, Charging Port 7, Loud Speaker 6, and others |
| Sitemap | 140 product URLs, 9 `/parts/` URLs, 71 technician profiles |
| Active listings API | `GET /api/products?limit=1` reported `total: 144` |
| robots.txt | `Disallow: /technician` |
| llms.txt | Present; recent listings used stored names and raw part-type slugs |
| Product document titles | Already partly cleaned, e.g. “Apple iPhone 13 Pro Max Display (Used) \| SparesX” |
| Banner | Homepage hero promo rendered above marketplace stats |

## 3. Confirmed existing functionality

Already implemented and preserved:

- Next.js App Router, MongoDB/Mongoose, cookie sessions, CSRF, blocked-seller exclusion.
- Public catalog limited to approved listings.
- Login-gated WhatsApp unlock and in-app chat.
- Product slug canonicalisation and `/product/<id>` redirects.
- Sold and `possible_duplicate` listings marked `noindex`.
- Sitemap exclusion of `possible_duplicate` product URLs.
- Deterministic condition-description assistant; generate only on seller click; no paid AI call.
- `/llms.txt`, `.md` URLs, `Accept: text/markdown`, MCP endpoint, server card, Content-Signal.
- Organization, WebSite, Product, Offer, BreadcrumbList JSON-LD.
- Promo placement, impression and click tracking.
- Reduced-motion CSS already present.
- No in-app payments or commissions.

## 4. Issues identified

1. Homepage H1/meta did not state India buy/sell intent clearly enough.
2. `/parts` category eligibility required a qualifying model leaf (`>= 2` listings on one model), so high-inventory categories with many single-model listings never appeared.
3. Hub headings exposed database slugs.
4. `formatListingTitle` produced “— Mobile Camera” and “Mobile Mobile”.
5. Seller descriptions could be appended into meta descriptions, including phone numbers.
6. No write-time or public-read contact sanitiser existed.
7. Related-product headings claimed exact-model compatibility even when results were mixed.
8. `robots.txt` `Disallow: /technician` is a prefix match and can block `/technicians` and `/technician-guidelines`.
9. Sitemap static `lastmod` was regenerated as “now” on every request.
10. Homepage promo sat above stats and used `object-cover`, which can crop creative.
11. No skip-to-content link.
12. Category/brand hub pages listed navigation only, without server-rendered listings.

## 5. Changes implemented

- Homepage H1, supporting copy, and commercial metadata updated.
- Central category-label resolver and product-title formatter.
- Inventory thresholds: category `>= 2`, brand `>= 2`, model leaf `>= 2`. Category and brand hubs no longer require a model leaf.
- Server-rendered hub listings, related category links, human labels, canonical/robots rules.
- Public contact detection/sanitisation; write-time rejection with a seller-facing message.
- Optional motherboard/display/camera/battery specification fields on the existing assistant.
- Honest related-listing headings.
- Safer JSON-LD serialisation.
- Robots rules scoped to `/technician$` and `/technician/`.
- Sitemap lastmod no longer stamps static pages with request time; brand hubs included independently of model leaves.
- llms.txt copy, human listing titles, and category-hub links.
- Homepage promo moved below stats; promo images use `object-contain`.
- Skip link, `#main-content` target.
- Parts-hub cache tag revalidation when listings change.
- Dry-run contact review script. No production writes.

## 6. Modified files and their purposes

### New files

| File | Purpose |
| --- | --- |
| `src/lib/products/categoryLabels.ts` | Human hub/part/nav labels and category intros |
| `src/lib/privacy/contactInfo.ts` | Contact detection, sanitisation, policy message |
| `src/lib/seo/jsonLd.ts` | JSON-LD stringify with `<` escaped |
| `scripts/review-contact-info.ts` | Read-only contact review |
| `tests/unit/listingTitle.test.ts` | Title, label, SEO, slug preservation |
| `tests/unit/contactInfo.test.ts` | Contact detection and false positives |
| `tests/unit/robotsAndHome.test.ts` | Robots prefix rules and homepage meta |
| `SPARESX_SEO_AND_AI_READABILITY_OPTIMIZATION_REPORT.md` | This report |

### Main updated files

| File | Purpose |
| --- | --- |
| `src/app/page.tsx`, `src/lib/seo/entities.ts` | Homepage H1/meta and banner placement |
| `src/lib/products/listingTitle.ts`, `src/lib/seo/productMeta.ts` | Titles, alts, sanitised descriptions |
| `src/lib/seo/partsHubsData.ts`, `src/lib/seo/partsHubs.ts` | Eligibility, labels, scoped listings |
| `src/app/parts/**` | Hub content, listings, related links |
| `src/app/sitemap.ts`, `src/app/robots.txt/route.ts` | Crawl coverage and lastmod |
| `src/lib/products/loadPublicProduct.ts` and public list/profile/agent loaders | Public sanitisation |
| `src/lib/products/createListing.ts`, edit/profile/request routes | Write-time contact rejection, including request edits |
| `src/lib/products/condition-desc/*` | Optional spec fields and generator sentences |
| `src/lib/agent/llms.ts`, `src/lib/agent/publicData.ts` | AI-readable labels and sanitised public data |
| `src/components/promo/PromoSlot.tsx` | Preserve aspect ratio without cropping |
| `src/app/layout.tsx`, `src/components/shell/AppShell.tsx`, `src/app/globals.css` | Skip link |

## 7. Database and index changes

- No schema migration.
- No new indexes. Hub pages still use the existing cached `partType × brand × deviceModel` aggregation, then one projected `find` for listings.
- No bulk update of product descriptions.
- Original seller text remains stored. Public responses sanitise a copy.
- Cache key bumped to `parts-seo-raw-hubs-v3` with tag `parts-hubs`.

Performance notes:

- Category cards on the homepage still use one aggregation of part-type counts.
- Hub pages reuse the cached raw groups; they do not query once per card.
- Sitemap still loads products with a projection (`_id slug updatedAt tags`), not one query per product.
- Public sanitisation is in-process string work, not extra database reads.

## 8. SEO improvements

- Homepage title: `SparesX | Buy & Sell New and Used Mobile Spare Parts in India`
- Homepage H1: `Buy and Sell Mobile Spare Parts in India`
- Product titles such as `Samsung Galaxy S22 Plus 5G Motherboard (Used)`
- Human category hubs, e.g. Mobile Motherboards, Mobile Phone Displays, Mobile Charging Ports
- Broader `/parts` coverage based on inventory, without creating single-listing thin pages
- Canonical URLs and existing product slugs preserved
- JSON-LD names/descriptions aligned with visible sanitised content
- Technician directory and guidelines no longer blocked by the `/technician` robots prefix

## 9. AI-readability improvements

Preserved: `/llms.txt`, Markdown routes, `Accept: text/markdown`, `Vary: Accept`, MCP discovery.

Updated:

- llms.txt explains India operations, direct buyer-seller transactions, Noon Computers, and Syed Idrees.
- Recent listings use formatted titles and human part labels.
- Eligible category hubs are linked.
- Public Markdown is generated from sanitised HTML, so seller phone numbers in descriptions are not republished.

## 10. Security and privacy improvements

- Detects Indian mobiles, `+91`, spaced/hyphenated numbers, emails, WhatsApp/Telegram links, `tel:` links, and spelled-digit sequences.
- Avoids common false positives: model numbers, SM- board codes, prices, RAM/storage, IMEI-length values.
- New/edited listings, request descriptions, and public profile `about` text are rejected when contact details are present.
- Public product, request list/detail, profile, metadata, JSON-LD, list APIs, and agent payloads sanitise remaining historical text.
- Owners/admins can still see original listing text on their own records.
- Logged-in WhatsApp and chat flows are unchanged.
- Original database values are not deleted.

## 11. Performance optimisations

- One cached hub aggregation continues to feed category, brand, model, and sitemap outputs.
- Hub listing queries use projections and a 24-item cap, with a browse-all link for the rest.
- Listing create/update/sold/delete now revalidates `/parts`, `/sitemap.xml`, and the `parts-hubs` tag.
- No new background workers, paid SEO APIs, or third-party ad scripts.
- Homepage remains ISR (`revalidate = 60`); parts hubs remain hourly ISR.

## 12. Test results

| Check | Result |
| --- | --- |
| `npm test` | 193 passed, 0 failed (re-run after request-detail sanitisation) |
| `npx tsc --noEmit` | Passed |
| `npm run build` | Passed |
| `npm run lint` | Repo-wide ESLint still reports many pre-existing errors unrelated to this change. New/edited audit files did not add new lint errors beyond previously existing issues in a few touched files (`page.tsx` `any`, `publicProfile.ts` `any`, request-route unused vars). |
| Local production server | Homepage H1/meta, search, CTAs, skip link, product title, unauthenticated contact gate, listing form fields, generated description, robots.txt, llms.txt verified |
| Local `/parts` | Empty because the local catalog has only 1 approved listing, below the category threshold of 2. This is intended thin-page protection. |
| Local contact dry-run | 1 product, 1 open request, 0 contact hits |

Browser checks used the rebuilt local production server. Production https://www.sparesx.com was **not** updated until this commit is deployed.

## 13. Backward compatibility verification

- Existing product slugs are unchanged. Title formatting is display-only.
- `/product/<ObjectId>` still redirects to the slug URL.
- Existing `/parts/[partType]/[brand]/[model]` URLs remain valid when the model still has `>= 2` listings.
- Category and brand URLs that previously 404’d because they lacked a model leaf can now resolve when inventory meets the new thresholds. That is additive, not a URL migration.
- Auth, WhatsApp unlock, chat, request posting, and listing approval rules are unchanged.
- No payment or commission features were added.

## 14. Deployment instructions

1. Deploy the current `main` commit through the existing Vercel pipeline.
2. Confirm production environment variables are unchanged.
3. Do **not** run a bulk description rewrite.
4. Optional, read-only: `node --import dotenv/config --import tsx scripts/review-contact-info.ts` against the production database only if the operator explicitly wants a review list. The script does not write.
5. After deploy, wait for hourly sitemap/hub revalidation or trigger a listing update to refresh caches.

## 15. Post-deployment verification checklist

- [ ] Homepage H1 is “Buy and Sell Mobile Spare Parts in India”
- [ ] Homepage title matches the recommended commercial title
- [ ] Search, Browse Parts, and Request a Part remain above the promo
- [ ] `/parts` shows human labels and more than the previous three slug hubs, where inventory allows
- [ ] `/parts/mobile-battery` and similar category URLs render listings
- [ ] Featured cards no longer show “Mobile Mobile” or “— Mobile Camera”
- [ ] A public product meta description does not contain a seller phone number
- [ ] Unauthenticated product pages still hide WhatsApp numbers
- [ ] Logged-in WhatsApp/chat still works
- [ ] `robots.txt` disallows `/technician$` and `/technician/`, and `/technicians` remains crawlable
- [ ] Sitemap still uses `https://www.sparesx.com`
- [ ] Sitemap product count remains lower than active listings if `possible_duplicate` rows exist
- [ ] `/llms.txt` lists human-readable recent listings and category hubs
- [ ] `/product/<slug>.md` still returns Markdown
- [ ] Existing product URLs still resolve

## 16. Outstanding issues and recommendations

- Historical listings that already contain phone numbers remain in the database. Public output is sanitised; a later owner-approved edit campaign can clean stored text.
- Local/dev catalogs below the hub threshold correctly show an empty `/parts` index.
- Product breadcrumbs can still link to a category/model hub that 404s when that hub is below threshold. This is pre-existing and was left unchanged to avoid inventing hub pages for thin inventory.
- Repo-wide ESLint is not clean; that predates this work.
- Google ranking, index coverage, and Lighthouse were not remeasured.
- Fixroo/house promo creative should be reviewed after deploy to confirm `object-contain` looks correct for the live assets.
- Admin product edits can still save contact details; public rendering sanitises them. Tightening admin writes can be a later moderation improvement.

## Original finding status

| Original finding | Status |
| --- | --- |
| 144 active listings | Already implemented / confirmed. Public API still reported 144 before deploy. |
| 69 open part requests | Already implemented. Rechecked `GET /api/requests?limit=1` during this pass: `total: 68`. The board remains public and login-gated for posting. |
| 140 product URLs in sitemap | Already implemented as intentional exclusion. The four missing production slugs are `possible_duplicate`, `noindex`, and reachable: `apple-iphone-13-pro-max-mobile-display-used-xay9s`, `apple-iphone-13-pro-max-mobile-display-used-gusi5`, `oppo-reno-5-pro-5g-mobile-camera-new-g9due`, `redmi-9a-mobile-camera-full-set-front-rear-wide-tele-used-66n1n`. |
| 71 technician profile URLs | Already implemented. No change to seller sitemap rules. |
| Three main SEO category hubs | Fixed. Category hubs now qualify from total inventory `>= 2`, not only from model leaves. |
| Nine `/parts` URLs | Fixed in code. After deploy, eligible category and brand hubs should increase beyond the previous nine URLs. Exact post-deploy counts were not measured on production. |
| Working robots.txt and sitemap.xml | Already implemented, with robots prefix collision fixed. |
| Accessible llms.txt | Already implemented and updated. |
| Product/Offer/Organization/WebSite/BreadcrumbList | Already implemented; serialisation hardened; product copy aligned. |
| Public product descriptions, pricing, specifications | Already implemented. |
| Inconsistent auto product titles | Fixed for display, SEO, cards, JSON-LD, alts, and llms.txt. Slugs unchanged. |
| Incomplete seller descriptions | Fixed in part: optional structured fields and the existing generator. Sellers can still write short descriptions. |
| Seller contact info in public descriptions and metadata | Fixed for public rendering and new writes. Historical stored text is preserved. |
| Limited SEO category hub coverage | Fixed. |
| Homepage commercial search intent | Fixed. |
| Large homepage banner | Fixed by moving it below marketplace stats and avoiding crop. |

## Previous vs updated implementation

| Surface | Before (production, 20 Dec 2026) | After (this codebase / local production build) |
| --- | --- | --- |
| Homepage H1 | Mobile spare parts, built for technicians. | Buy and Sell Mobile Spare Parts in India |
| Homepage title | Marketplace for Technicians | Buy & Sell New and Used Mobile Spare Parts in India |
| `/parts` labels | `mobile-motherboard` | Mobile Motherboards (when eligible) |
| `/parts` eligibility | Model leaf `>= 2` required | Category/brand `>= 2` total listings; model leaf still `>= 2` |
| Card title | Apple iPhone 12 — Mobile Camera | Apple iPhone 12 Camera |
| SEO title | Already partly cleaned | Condition-aware formatted title |
| Meta description | Could append raw seller text | Sanitised seller note only |
| robots `/technician` | Prefix disallow | Exact `/technician$` and `/technician/` |
| llms recent listing | Stored name + raw slug | Formatted title + human part label |
| Product slugs | Unchanged | Unchanged |
| Sitemap 140 vs 144 | Unexplained in the original brief | Confirmed: 4 `possible_duplicate` noindex listings |

Local verification used a one-listing development catalog, so local `/parts` stayed empty by design. Production hub expansion will be visible only after this commit is deployed.
