# Adrafteo Project

## Vision

Adrafteo helps online resellers create reusable marketplace listing templates, fill in variables, and copy ready-to-post adverts quickly.

## Current Stage

**MVP / closed beta**

The product is ready for a small group of first users and feedback collection. It is not yet ready for a large public launch.

## Architecture

```text
React + Vite frontend
        |
        | Supabase client with publishable key
        v
Supabase Auth + PostgreSQL
        |
        +-- user accounts
        +-- personal templates
        +-- feedback submissions
```

Advert generation runs in the browser. It replaces variables such as `[Brand]`, `[Size]`, and `[Condition]` without calling an AI service or backend function.

## Stack

- React 18
- Vite
- Supabase Auth
- Supabase PostgreSQL
- Vercel for hosting
- IONOS for the `adrafteo.com` domain and email forwarding

## Implemented

- eBay Watch (new **Watch** tab): saved eBay.com searches (keywords, by default all required in the title because eBay also matches descriptions, whole-word excluded words, USD price range, condition, Buy It Now/auction, 3–60 min frequency, active and notify switches) checked by a background job using the official Browse API (OAuth client credentials with a token shared between serverless instances). Supabase pg_cron calls `api/watch-run.js` every minute (works on the Vercel Hobby plan); due searches are leased with `FOR UPDATE SKIP LOCKED`, and identical searches from several sellers share one eBay call. Deduplication relies on a unique `(search_id, ebay_item_id)` key. The first check, and the first check after a criteria change or reactivation, is silent; listings created before `watch_since` are ignored. Quotas: daily call counter with a 4,500 budget, global pause after HTTP 429 (Retry-After), exponential per-search backoff capped at one hour, and a load factor that stretches intervals when planned calls exceed the budget. Notifications are decoupled from detection and retried up to 5 times: Web Push (service worker, VAPID, one subscription per device) and Telegram (single-use start link, webhook, photo + button), each switchable per seller with a test button; email is reserved in the notifier interface. Bursts send 5 alerts plus a summary. The feed offers Ignore (undoable), Restore and Add to inventory, which converts USD to EUR and puts shipping in "Seller → forwarder" when the delivery location is marked as a forwarder. Delivery location stores only country + postal code. Free-plan limits (3 active searches, 3 min minimum) live in `watch_user_limits` for a future paid plan. Added `api/ebay-account-deletion.js` for eBay's Marketplace Account Deletion requirement (no eBay member data is stored). Run `supabase/ebay_watch.sql`, then `supabase/ebay_watch_cron.sql` after storing the Vault secrets; see README for the eBay, Telegram, VAPID and Vercel variables.

- Inventory sorting now supports purchase cost, resale value (actual sold price or target for unsold rows), realised ROI and sale date in both directions, including sub-items inside lots. Lot resale totals aggregate child values, ROI matches the displayed realised lot ROI, and sale date uses the lot date or latest child sale. Missing values sort last in either direction.

- Overview money-spent bar now marks the cumulative arrived value (all statuses except in_transit) at the transit boundary. Added a full-width cash-flow grouped bar chart with weekly/monthly periods, 12-period history navigation, incoming/outgoing/net totals and keyboard/touch period details. Purchases use item/lot purchase dates with allocated imports removed to avoid double counting; imports use shipment dates and include paid VAT, and sold-row revenue/seller fees use sale dates. Undated amounts are reported separately. This reconstructs flows from current inventory and recorded shipments, so deleted purchases and unrecorded payment dates are unavailable. No SQL change required.

- Atomic quantity splitting shares acquisition costs, shipment fees and sale totals by physical quantity with exact-cent conservation, independently of whole-unit shipment quantities. Cost-only allocations may have zero shipped units; shipment deletion still reverses every share. Overview, inventory and lot counts use physical quantities.
- Full lot editing supports adding/removing sub-items, quantities/statuses and item details with unsaved protection and undo for pending removals. Goods, lot delivery and each shipment's existing lot share are redistributed by quantity across all remaining rows, including new ones; other lots/standalone shares of a shipment are unchanged. Physical shipment allocations remain whole and are capped to the corrected lot quantity; costs are conserved. Removed individual delivery/sale details are deleted. Previews match the per-shipment cent allocation. RPCs reject stale edits and require explicit removed IDs/versions; the entire update rolls back on error. Re-run `supabase/quantity-lots.sql` after `supabase/inventory.sql` for the updated RPCs, owned-allocation update policy and zero-quantity accounting shares.

- Lot creation now confirms discarding unsaved input when closing with the cross, backdrop or Cancel, and warns before browser refresh/closure. Empty forms close directly; successful saves remain uninterrupted.

- Fixed local `vercel dev` startup for the static build configuration: explicitly use `npm run dev` instead of an inferred Yarn command and make Vite honour Vercel's `PORT`, with strict port binding when supplied. Normal Vite development still defaults to port 5173.

- Multilingual public site: English at the root plus French (/fr), Spanish (/es), German (/de) and Italian (/it), 75 prerendered indexable pages with reciprocal hreflang, localized structured data and a multilingual sitemap. Translations live in src/content/<locale>.js and load per language in the browser. Legal pages, the workspace, sign-in and the 404 page remain English. See docs/plan-seo-geo.md.
- SEO/GEO V2: www now 308-redirects to the apex domain; 15 indexable pages (new eBay Watch, Claude connector, import shipment costs, guides hub, listing template examples, import cost allocation guide and About); linked Organization/WebSite/WebApplication/BreadcrumbList/Article/FAQPage JSON-LD; visible breadcrumbs and guide dates; sitemap lastmod; llms.txt and llms-full.txt generated at build from public-content.js; resized favicon/app icons and web manifest. Off-site steps (Search Console, Bing, backlinks) are listed in docs/plan-seo-geo.md.
- SEO/GEO V1 in English: 11 public routes are rendered to static HTML during `npm run build` using React/Vite and hydrated in the browser, with no added dependencies or rendering server. Public pages load independently of Supabase. Each page has its own title, description, canonical and social metadata; FAQ answers and JSON-LD share one data source. Added templates, reseller inventory and profit pages plus two practical guides with a verified cost/profit/ROI example. Added a raster social image and moved the optional llms.txt into public assets; the sitemap is generated from indexable routes.
- Separated the marketing root from `/app` (noindex) while preserving existing root Supabase callbacks. Public navigation uses real URLs; authenticated users can return through `/app`. Static Vercel configuration includes a generated 404 page and avoids a catch-all SPA rewrite. Legal pages remain available with noindex. The canonical origin remains https://adrafteo.com and English is the confirmed V1 language; translations follow V1 approval.
- Added built-artifact SEO and browser regression runners. Remaining external checks: production HTTP/domain redirects and 404 behavior, actual Google OAuth/provider setup, social platform previews, Search Console/Bing verification and sitemap submission, acquisition analytics and field Core Web Vitals. Local routing checks use the Vite production-preview server; they do not validate a live Vercel deployment or search indexing. No SQL migration is required for this update.

- Added a Google OAuth button to sign-in/sign-up with loading/error handling and a return to the application root through the existing Supabase session listener. Failed/cancelled callbacks reopen authentication and clear OAuth error parameters. Google Cloud OAuth credentials, Supabase provider activation and allowed redirect URLs still need configuration before live Google authentication can be verified; see README. No additional frontend secret or SQL migration is needed.

- Replaced the shipment modal with a dedicated light-themed Import shipment page: searchable inventory and collapsible lots, explicit/partial selection, per-row quantities and current/added/final cost previews, optional forwarding fees, goods-only VAT explanation and custom-base override, three allocation methods with inline validation, additional-cost acknowledgement, and unsaved-input protection. Desktop uses inventory and costs columns; mobile stacks them without nested scrolling.
- Confirmed with frontend and PostgreSQL regression tests that automatic import VAT defaults to selected base purchase value only, excluding seller-to-forwarder delivery, allocated lot shipping and all shipment fees. A manually entered taxable base explicitly overrides that default. No database behavior change or new migration is required for this page.

- Lot acquisition shipping is now shared across child items by physical quantity and included once in each final price. Create-lot forms preview the shares and final totals; database triggers keep allocations and lot totals consistent after shipping edits, quantity changes, item additions/removals and shipment changes. Re-run supabase/inventory.sql to add lot_shipping_cost and repair existing lots without accumulating fees on migration reruns.
- MoneyInput now emits an immutable text value so deferred form-state updates cannot read a cleared or reformatted DOM value during lot price entry.

- Price inputs now preserve in-progress decimal text and the cursor while typing, accept either a comma or a dot, and format to two decimals only on blur. A shared MoneyInput covers item, lot and shipment forms while keeping EUR conversion and form resets; conversion rounding handles half-cent floating-point boundaries.

- Reorganised Overview into three upper sections (Marketplace performance, Inventory by status, next actions) and two lower charts (money spent vs recovered and a purchase-value donut for kept, to-resell and sold items). The donut includes acquisition costs, classifies transit items as to-resell, and handles empty data; sections stack on smaller screens.

- Added visible color markers beside all Overview chart labels, including Kept through In transit, Realised and Potential. Legend styles now apply at every screen width, and inventory-status colors match the cash-flow chart.

- Split the active React code into pages, components and shared business helpers; removed unused legacy lot components. See README for the source map.
- Unified the stock definition across Overview and Inventory: kept, in-transit and sold items are excluded.
- Clarified sale costs as marketplace commission plus seller-paid shipping to the buyer; acquisition shipping remains separate. Shipment forms no longer prefill acquisition shipping that is already included in purchase cost.
- Fixed the invalid inventory SQL ALTER TABLE and added atomic save/delete shipment RPCs, with RLS, item-ownership checks, quantity/total validation and rollback on failure. Re-run supabase/inventory.sql before using the updated shipment UI.
- Fixed manual shipment entry from zero, zero-value purchase allocation, exact-cent shipment rounding, VAT mode/zero-base handling, and currency conversion in lot forms. Stabilized default generator values so typing is not reset by fresh empty objects.
- Added dependency-free business regression tests (npm test) and a PostgreSQL-in-memory SQL regression runner, including migration reruns, two-account isolation and simulated late failures. Production build validated locally.


- Landing page for unauthenticated visitors
- Light-themed sign-in and account creation screen aligned with the Adrafteo palette
- Dedicated authenticated Account page with workspace return navigation, password change, and double-confirmed account deletion
- Account display preferences include a device-saved date format selector (`DD/MM/YYYY`, `MM/DD/YYYY`, or `YYYY-MM-DD`); language selection is prepared as a disabled English placeholder for a future localization update
- Added reversible `Kept` inventory status, including inventory filtering, lot summaries, database checks, and the overview cash-flow chart
- Applying common lot values now also updates the lot-level status; `Kept` is available in all active item and lot status selectors
- Overview cash-flow chart now segments Money spent from left to right as Kept, Sold, Listed, In stock, and In transit, with each segment showing its amount and percentage; Recovered continues to combine realised revenue and resale potential
- Cash-flow segmentation also includes the existing `To list` status so all inventory purchase values remain visible in the Money spent bar
- Account display preferences include a device-saved currency selector for EUR, GBP, and USD; amounts remain stored in EUR and are converted for display and data entry using live rates with local fallback rates
- Restyled the Feedback modal to match the current light design with a wider white surface, clearer fields, readable feedback area, and responsive actions
- Light-themed FAQ, legal notice, privacy policy, and terms pages aligned with the public and workspace UI
- Public Pricing page with a two-column Free plan feature comparison, linked from public and authenticated footers
- Reworked the public landing page to closely follow the provided mockup's dense product-first structure: centered hero, three-column template/variables/output preview, workflow metrics, capability panels, three-step flow, factual beta positioning, FAQ content, and time-saving copy without unsupported automation or sales claims
- Added the provided Adrafteo logo variants to the public assets and integrated the white plume mark into the landing navigation, product preview, authenticated workspace header, and favicon
- Cleaned unused landing-page CSS for removed sections and redundant overrides while preserving the existing legacy component foundations pending a broader visual regression pass
- Refined the authenticated Cross variables panel with clearer reusable-value guidance, structured variable rows, an empty state, and responsive layout
- Adrafteo branding and favicon
- Email/password sign-up and sign-in through Supabase
- Personal templates loaded from Supabase
- Template title and description fields
- Variables in titles and descriptions
- Client-side advert generation
- Copy generated listing text
- Three-template desktop grid with bounded previews
- Unsaved-change confirmation for template editing and generation
- Account settings modal
- Password change
- Permanent account deletion with double confirmation
- Default sneaker resale template per user
- Feedback form for anonymous and authenticated visitors
- Dedicated FAQ page linked beside the feedback action in public and authenticated navigation
- Feedback storage in Supabase
- Inventory page with one row per physical item, stock status, target sale price, realised sale price, fees, profit, ROI, multiple platforms, condition, notes, and optional template link
- Inventory dashboard with stock, purchase value, target sale value, realised sales, and realised ROI
- Inventory items can launch their linked template in the advert generator, with obvious item values prefilled when variable names match
- Inventory lots can group multiple detailed items under one expandable summary row; standalone items remain supported
- Inventory uses one compact folder-style list for standalone items and expandable lots, with physical-unit sold counts and ROI pills.
- Inventory lots and standalone items share one sortable stream and can be ordered by purchase date, purchase price, or name in ascending or descending order
- Inventory items and lot sub-items support an `In transit` status; transit items remain visible and filterable but are excluded from the in-stock dashboard count
- Lots now also have an independent `In transit` status shown on the lot row and editable separately from each sub-item status
- Lot summary rows mirror standalone item columns and alignment: status summary, purchase price, target price, sold value, ROI, Generate, Duplicate, Edit, and Delete actions, with matching `purchase` and `sold` labels
- Lot creation automatically distributes the lot purchase and target sale prices across its sub-items, while preserving manual per-item overrides
- Inventory items support physical quantities, base purchase prices, and separate inbound costs; existing items are migrated to quantity 1
- Item and lot purchases support a separate seller-to-forwarder (seller → MYUS) shipping cost; it is included in effective purchase cost, while shipment requests remain for forwarder-to-home and shared import costs
- Shipments can allocate store-to-forwarder delivery, forwarder-to-home delivery, monthly subscription, VAT, and additional fees across selected physical units using value-based, equal, or manual allocation
- Shipment VAT supports not applicable, manual, and automatic rate-based modes, with an option to exclude VAT from item cost
- Shipment allocations are stored separately, flag previously assigned items, update item and lot effective costs, and can be deleted to reverse their allocations
- Add shipment now prefills `Store to forwarder` from the selected items' seller-to-forwarder shipping costs while keeping it editable; item and lot `Final price` values are updated when shipment costs are allocated or reversed
- Lot creation supports common purchase date, status, type, condition, and platform values that can be applied to all sub-items before saving
- Inventory item and lot creation forms use a wider light layout with grouped pricing, listing, and shared-value sections; lot sold summaries only appear when the lot contains `to_list`, `listed`, or `sold` items
- Lot common purchase dates now apply to the lot itself, and lot purchase prices are allocated across individual item totals proportionally to each item's quantity
- Lot price allocation now normalizes numeric input explicitly, including decimal-comma input, and preserves the exact lot total in cents
- Individual lot purchase prices now recalculate immediately whenever the lot purchase price or an item quantity changes
- Templates, standalone inventory items, and lot sub-items can be duplicated into editable copies
- Lots have their own template, purchase/sale pricing, and a single lot-level advert generation action; common lot variables can prefill item-list content
- Cross variables provide reusable per-user default values across all templates, with multi-line generator inputs and visible recognized-variable chips
- Vercel deployment configuration
- Legal footer navigation and dedicated English legal pages for the legal notice, privacy policy, and terms of use; owner identity and contact email are filled, while postal address, final hosting details, retention periods, and jurisdiction still require confirmation before public launch

## Supabase SQL Files

Run these files in the Supabase SQL Editor:

- `supabase/default_template.sql`: creates a personal starter template for new users and adds it to existing users once.
- `supabase/delete_my_account.sql`: creates the authenticated account deletion RPC.
- `supabase/feedback.sql`: creates the feedback table with insert-only RLS policies.
- `supabase/inventory.sql`: creates the user-owned inventory and inventory-lot tables, RLS policies, indexes, item relationships, and the optional template relationship.
- `supabase/inventory.sql`: also adds the quantity/cost migration and shipment/allocation tables; re-run it in Supabase before using shipment features.
- `supabase/cross_variables.sql`: creates reusable user-owned default values for variables shared across templates, with RLS policies.
- `supabase/ebay_watch.sql`: eBay Watch tables (searches, detected listings, settings, push subscriptions, limits, private job state), RLS with column grants, and the job functions reserved to the service role. Run after `inventory.sql`.
- `supabase/ebay_watch_cron.sql`: schedules the eBay Watch job every minute and a nightly purge with pg_cron/pg_net, reading the job URL and secret from Supabase Vault.

The `templates` table must already exist with at least:

```text
id          uuid primary key
user_id     uuid referencing auth.users
name        text
 title       text
content     text
created_at  timestamptz
updated_at  timestamptz
```

## Environment Variables

Local `.env.local` and Vercel should contain only the public Supabase frontend values:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-key
```

Never commit `.env.local` or expose a Supabase `service_role` key.

The current feedback implementation stores submissions in Supabase. It does not require Resend, SMTP, or a Vercel API function.

## Local Development

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

Validate a production build:

```powershell
npm run build
```

## Deployment

Vercel settings:

```text
Framework: Vite
Build command: npm run build
Output directory: dist
```

Configure the two `VITE_SUPABASE_*` variables in Vercel for Production, Preview, and Development. Add the deployed Vercel URL to Supabase Authentication URL Configuration.

## Known Limitations

- No AI-assisted listing generation yet.
- No image upload or image hosting.
- Inventory SQL must be run manually in Supabase before the Inventory page can load or save items. Re-run the file for existing inventory installations to add the multi-platform column and migrate the legacy platform value.
- Lot support requires re-running `supabase/inventory.sql` after the existing inventory migration so the `inventory_lots` table and `lot_id` relationship are created.
- Shipment support requires re-running `supabase/inventory.sql` so quantity, inbound-cost, final-price, shipment, and shipment-allocation columns/tables and RLS policies exist.
- Re-run `supabase/inventory.sql` after adding seller-to-forwarder shipping fields so existing inventory tables receive the new cost columns.
- Re-run `supabase/inventory.sql` after this status change so the inventory and lot status constraints accept `in_transit`.
- Cross variables require running `supabase/cross_variables.sql` in Supabase before using the `Cross variables` menu.
- No billing or subscriptions.
- No admin dashboard for feedback; feedback is read from Supabase Table Editor.
- Feedback submissions are insert-only but need CAPTCHA or rate limiting before a public launch.
- eBay Watch shares one eBay quota (5,000 Browse calls/day by default) across all sellers: about 9 searches at a 3-minute frequency before intervals are stretched. Request a higher limit through eBay's Application Growth Check before opening it widely. Shipping costs depend on what eBay returns in search results (often missing for calculated shipping). Web Push on iPhone requires adding Adrafteo to the home screen; Brave may need "Use Google services for push messaging". Email notifications are not connected yet. The eBay Watch job runs on Vercel Hobby, whose terms exclude commercial use: move to Vercel Pro before the paid plan.
- Legal texts are present in-app; the owner name/contact email and retention periods are filled (two years after last connection for account data, 90 days for feedback), but the postal address, final hosting region, jurisdiction clause, and final legal review still need confirmation before going live.
- No automated browser end-to-end tests yet. Business regression tests are available through npm test; the SQL runner is documented in README.
- No migration tooling; SQL files are currently run manually in Supabase.
- SEO foundations are present: metadata, Open Graph, robots.txt, sitemap.xml, JSON-LD and public FAQ content. Search indexing and ongoing monitoring still require follow-up.
- Initial light workspace redesign started from the Adrafteo reference palette (`#B0413E`, `#FFCB47`, `#F5EDF0`, `#333745`, `#6A994E`): the authenticated Templates view now has a responsive light shell, branded navigation, search, and denser template cards while preserving Supabase data and actions.icated FAQ page.
- Refined the Templates view toward a more editorial, ergonomic interface: workspace metrics are now presented as an inline summary rather than generic cards, while template cards remain intentionally retained; duplicate is now an explicit action beside edit.icated FAQ page.
- Removed non-functional reference-only labels (`FEEDS`, `Personal`, and year-based template badges) and placed the real `Create template` action at the right of the Templates summary row.icated FAQ page.
- Added a data-driven Overview workspace with inventory, template, marketplace, sales, profit, ROI, and recent activity summaries, using the existing Supabase-loaded records and responsive editorial sections instead of generic dashboard cards.icated FAQ page.
- Corrected Overview stylesheet scoping so its desktop grid, spacing, metric columns, activity table, and responsive layout render consistently outside the legacy mobile media rules.icated FAQ page.
- Added dependency-free Overview visualisations: a true two-row cash-flow bar chart comparing money spent with realised revenue followed by potential resale value, plus a horizontal inventory-status chart, all derived from current inventory records.icated FAQ page.
- Overview is now the default authenticated workspace view so performance visualisations are immediately visible after sign-in; explicit final CSS overrides protect its layout from legacy stylesheet ordering.icated FAQ page.
- Added final scoped overrides for the cash-flow bar elements so the two horizontal bars and stacked revenue segments remain visible despite legacy responsive CSS ordering.icated FAQ page.
- Reworked the Inventory view into a light, dense registry layout: inline metrics, editorial filters, plain table-like lot/item rows, and restrained status treatments while preserving all inventory actions and data.icated FAQ page.
- Completed the Inventory light-theme pass across the list itself, including lot summaries, nested item rows, standalone rows, pills, and row actions; no dark list surfaces remain in the workspace view.icated FAQ page.
- Fixed the Inventory theme scope so its light selectors target the Inventory page itself rather than the public Landing wrapper; the heading, filters, rows, and actions now receive the intended light styles.icated FAQ page.
- Aligned lot item rows with standalone inventory rows: identical name/status/purchase/target/ROI/action order, comparable row height, and shared status badge colors.icated FAQ page.
- Differentiated Inventory status badges while retaining green for `Sold`: blue `In stock`, yellow `To list`, purple `Listed`, and orange `In transit`.icated FAQ page.
- Added effective resale value to both standalone and lot item rows, positioned between target sale price and ROI.icated FAQ page.
- Reworked the public Landing page into the same light Adrafteo visual system: clear typography, red/ochre/green accents, restrained product preview, editorial benefit/FAQ sections, and a lighter CTA/footer.icated FAQ page.
- Added authenticated navigation to the public Landing page, with a `Workspace` return action so signed-in users can browse the marketing page without signing out.icated FAQ page.

## Next Priorities

### Before the first beta users

- Run and verify all Supabase SQL files.
- Test account creation, template creation, generation, feedback, password change, and account deletion.
- Test data isolation with two separate accounts.
- Confirm Vercel environment variables and production auth redirect URLs.
- Monitor feedback and authentication errors.

### After initial feedback

- Improve the most common confusing workflow.
- Add an admin-only feedback view or notification workflow.
- Add CAPTCHA/rate limiting to public feedback.
- Add basic automated tests.
- Consider image fields or image storage if users ask for them.

### Later

- Optional AI assistance behind an explicit user action.
- Usage limits and billing only if the product demonstrates repeated value.
- MCP integration only if an agent needs structured access to templates or generation tools.

## SEO and GEO Roadmap

SEO means making the site easier for search engines to discover, understand, and rank for useful searches. GEO means making the same information clear and reliable for generative search engines and AI assistants. There is no single GEO tag; crawlability, useful content, clear answers, structured data, and external trust signals are the foundation for both.

The product remains multi-platform. Adrafteo should explain that one reusable template can produce adverts for Vinted, eBay, Depop, and other marketplaces. We should not create thin duplicate pages that incorrectly imply a different product for each platform.

### Phase 1: define the search strategy

- [x] Confirm the initial audience: online resellers and marketplace sellers.
- [x] Confirm the first language: the current UI and landing page are in English, so the first SEO content will remain coherent in English.
- [x] Confirm the first geographic market: target the global English-speaking market without country-specific local SEO for the initial launch.
- [x] List initial user questions and search intents around reusable listing templates, marketplace adverts, product descriptions, and faster listing workflows.
- [x] Choose one primary topic for the home page: reusable marketplace listing templates for resellers.
- [x] Keep the product promise consistent across the website, YouTube, social profiles, and any future directory listings.

Initial search-intent hypotheses to validate before writing metadata or long-form content:

- People looking for reusable marketplace listing templates.
- Resellers looking for a faster way to write product titles and descriptions.
- Sellers looking for Vinted, eBay, Depop, or multi-marketplace listing templates.
- Sellers looking for a way to fill product variables and copy a ready-to-post advert.
- Users asking how to standardize listings across several marketplaces.

Initial user questions to answer in public content:

- What is a reusable marketplace listing template?
- How can resellers write listings faster?
- Can one template be adapted for Vinted, eBay, Depop, and other marketplaces?
- How do variables such as brand, size, and condition work?
- Are Adrafteo templates private?
- Does Adrafteo use AI to generate adverts?

The initial SEO and GEO strategy will use international English. Avoid country-specific claims, local business markup, local phone numbers, or location pages unless the product later adopts a specific regional strategy.

**Objective:** target useful searches with one clear product position instead of repeating generic marketing phrases or stuffing keywords.

### Phase 2: improve the public page metadata

- [x] Replace the generic `<title>` in `index.html` with a descriptive, unique title containing the product category.
- [x] Add one concise `meta description` explaining what Adrafteo does and who it helps.
- [x] Add the canonical URL for `https://adrafteo.com/`.
- [x] Add Open Graph metadata: `og:title`, `og:description`, `og:url`, `og:type`, and `og:image`.
- [x] Add Twitter/X card metadata using the same approved title, description, URL, and image.
- [x] Keep the favicon and theme color consistent with the brand.

The first social preview asset is `public/og-image.svg`. Phase 6 should assess replacing it with an optimized PNG or other broadly supported bitmap asset.

**Objective:** control how the home page is understood in search results and how it appears when shared in messaging apps, social networks, or work tools.

### Phase 3: improve the landing page content

- [x] Make the landing page `h1` explicitly describe reusable marketplace listing templates.
- [x] Rewrite the supporting paragraph to mention reusable templates, variables, ready-to-copy adverts, and the reseller audience naturally.
- [x] Keep one clear `h1`, then organize sections with meaningful `h2` and `h3` headings.
- [x] Explain that the same template can be adapted for multiple marketplaces instead of creating one product page per marketplace.
- [x] Add a visible FAQ section with questions such as: What is Adrafteo? How do reusable listing templates work? Can I use Adrafteo for Vinted, eBay, and Depop? Are templates private? Does Adrafteo use AI?
- [x] Make every FAQ answer factual, concise, and visible in the rendered page.
- [ ] Add clear public links to privacy, terms, contact, and any future documentation pages.

The public landing page now explains Adrafteo as a multi-platform workflow. Marketplace-specific pages remain intentionally deferred because the product uses one reusable template model across platforms.

**Objective:** make the product immediately understandable to visitors, search engines, and generative engines, while answering the questions users actually ask.

### Phase 4: add crawl and index files

- [x] Create `public/robots.txt` with `Allow: /` and the absolute sitemap URL.
- [x] Create `public/sitemap.xml` containing only public, canonical, indexable URLs.
- [x] Keep private account, authentication, and user workspace URLs out of the sitemap.
- [ ] If private URLs become real routes, consider `Disallow: /app`, `Disallow: /account`, and `Disallow: /auth` in `robots.txt`.
- [x] Never treat `robots.txt` as a security mechanism. Supabase Auth and RLS must protect private data.

The current sitemap contains only `https://adrafteo.com/` because the application does not yet expose separate public or private URL routes. Additions to the sitemap must be made when new canonical public pages are created.

**Objective:** help crawlers discover public content while avoiding wasted crawling of private application surfaces.

### Phase 5: add structured data

- [x] Add JSON-LD for the public product as a `WebApplication` or suitable `SoftwareApplication` entity.
- [x] Include only facts that are true: product name, URL, description, category, and supported operating context.
- [x] Add `FAQPage` structured data only when the same questions and answers are visibly present on the page.
- [x] Do not add fake reviews, ratings, prices, or claims that are not displayed and verifiable.
- [x] Validate the `WebApplication` structured data after deployment with Google's rich result testing tools.
- [ ] Confirm that Google's tools detect the `FAQPage` structured data after the production page has finished processing.

The current JSON-LD is embedded in `index.html` and describes the public Adrafteo application and the visible landing-page FAQ. Adrafteo is currently free during the beta. Do not add `aggregateRating` until genuine, verifiable user reviews exist. Do not add `offers` until the future subscription plans and pricing are defined and publicly published; possible prices such as 2/6 or 5/15 are only hypotheses at this stage.

**Objective:** give search engines and generative systems machine-readable context about Adrafteo without creating misleading markup.

### Phase 6: performance, accessibility, and rendering

- [x] Check the mobile layout visually at representative phone and desktop widths.
- [x] Add a skip link, visible keyboard focus states, navigation labeling, and reduced-motion support.
- [x] Preserve labels and semantic descriptions for the public interactive elements and product preview.
- [x] Audit contrast and image alternative text in a browser-based accessibility check.
- [x] Measure Core Web Vitals: LCP 0.24s, INP within the passing range, and CLS 0.
- [ ] Reduce unnecessary JavaScript and avoid layout shifts on the public page.
- [x] Confirm that the initial Open Graph asset is displayed by social preview tools.
- [ ] Redesign the Open Graph image so it matches the final Adrafteo visual identity and theme palette.
- [ ] Replace the initial SVG Open Graph asset with an optimized bitmap image if social-platform compatibility testing requires it. It should be a social preview image, not a decorative page background.
- [ ] Assess whether the public landing page should be pre-rendered or moved to SSR if organic search becomes a major acquisition channel.

The public page currently scores 100 in the reported Lighthouse categories. The report identifies approximately 75 kB of unused JavaScript; this is a secondary optimization task, not a current user-facing performance blocker. The Open Graph asset works technically but needs a future UX/UI and brand-palette redesign for the planned light and dark themes. Google Search Console is still processing the submitted data.

**Objective:** make the public page fast, stable, usable, and available in a form that crawlers can reliably process.

### Phase 7: YouTube and external authority

- [ ] Create a short product demonstration showing the problem, creation of a reusable template, variable filling, and copying the final advert.
- [ ] Use a descriptive YouTube title and description containing the real product use case, not only the brand name.
- [ ] Link the video to `https://adrafteo.com/` and link the website back to the video when useful.
- [ ] Add captions or a transcript so the explanation is accessible and textually understandable.
- [ ] Reuse the transcript as source material for a help article or FAQ, without duplicating it mechanically.
- [ ] Seek genuine mentions from relevant reseller communities and resources; avoid mass-produced or purchased backlinks.

**Objective:** demonstrate the product, create a useful external source, and build genuine trust signals for SEO and GEO.

### Phase 8: public information architecture

- [ ] Keep the home page as the main multi-platform product page.
- [ ] Add a general guide or documentation area only when it answers a distinct user need.
- [ ] Create marketplace-specific pages only if they contain genuinely different, useful content and still explain that Adrafteo uses reusable templates across platforms.
- [ ] Add internal links between the home page, FAQ, guides, documentation, and sign-up entry point.
- [ ] Use stable, readable URLs and one canonical URL per public page.

**Objective:** expand the number of useful entry points without producing thin duplicate pages or contradicting the multi-platform product model.

### Phase 9: search monitoring and iteration

This phase is intentionally last. The domain is already connected to Google Search Console, but monitoring and submission still need to be completed after the public SEO files and content are ready.

- [x] Deploy the SEO changes to `https://adrafteo.com/`.
- [x] Confirm that `https://adrafteo.com/robots.txt` returns the expected file.
- [x] Confirm that `https://adrafteo.com/sitemap.xml` returns valid XML.
- [ ] Submit the sitemap in Google Search Console.
- [ ] Request indexing for the home page after the final public content is deployed.
- [ ] Inspect indexing status, discovered URLs, search queries, impressions, clicks, click-through rate, and average position.
- [ ] Configure Bing Webmaster Tools and submit the same sitemap when appropriate.
- [ ] Review the data after several weeks and improve the pages based on real queries instead of assumptions.

The production domain and SEO files are reachable. Google Search Console is still processing the property, and organic indexing has not yet been confirmed. A search for the brand and product phrase may therefore return the GitHub repository before Google discovers and indexes the public domain.

**Objective:** measure discovery and search demand, identify technical problems, and improve the content using evidence.

### SEO and GEO implementation rules

- Public content must be written for users first and remain factually accurate.
- New public features should include an intentional title, description, heading structure, canonical URL, and sharing behavior where relevant.
- New public pages should be considered for sitemap inclusion, structured data, internal links, and FAQ-style answers where appropriate.
- Private user data, templates, account screens, and authenticated workflows must never be exposed for indexing.
- Do not add keyword stuffing, hidden text, fake structured data, fake reviews, or duplicate pages solely to target search terms.
- After each substantive SEO or GEO implementation, run `npm run build` and update this section with the completed work.

## Product Decisions

- Keep generation client-side to minimize hosting and API costs.
- Use Supabase as the source of truth for user data.
- Give each user a copy of the default template so it can be edited or deleted independently.
- Keep the MVP focused on reusable text templates before adding AI or marketplace integrations.
- Keep Adrafteo free during the current beta while validating repeated user value.
- Defer the economic model and subscription tiers until the feature set and user feedback justify a pricing decision.
- eBay Watch uses the official eBay Browse API only (no scraping), on eBay.com (`EBAY_US`) with prices in USD, converted to EUR only when a listing is added to the inventory. The job is scheduled by Supabase pg_cron rather than Vercel Cron so it can run every minute on the Hobby plan. It is free for every account with plan limits stored in the database, to become a paid feature later. Telegram and Web Push ship first; email waits for a sending service and DNS setup.
- Potential monetization hypothesis: a limited free plan for the core template workflow, a first paid plan with higher or removed limits plus listing management, and a higher plan with crosslisting and sales analytics. Prices and final plan names remain undecided.

### Potential product and pricing ladder

This is a hypothesis for validation, not a committed pricing model:

1. **Free:** create reusable templates and generate adverts within a clear usage or storage limit.
2. **Listing management plan:** unlock higher limits or unlimited usage, save and manage active listings, track listing status, and organize product information.
3. **Crosslisting and analytics plan:** adapt or distribute listings across supported marketplaces when technically and contractually possible, then provide dashboards for sales performance, time to sale, and return on investment.

The analytics plan must not promise ROI or time-to-sale insights until Adrafteo has reliable data such as item cost, fees, sale price, dates, shipping costs, and marketplace source. Crosslisting should begin with manual or export-assisted workflows unless official marketplace APIs provide a stable and permitted integration.

## Development Workflow

- Project-wide Copilot rules live in `.github/copilot-instructions.md`.
- After substantive implementation, architecture, schema, deployment, or security changes, update this file so it remains the source of truth for project state.
