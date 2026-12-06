# Adrafteo

Adrafteo helps resellers create reusable listing templates, fill in variables, and copy ready-to-post adverts in seconds.

## Stack

- React + Vite
- Supabase Auth
- Supabase PostgreSQL
- Vercel for hosting

## Local setup

Requirements:

- Node.js 18 or newer
- A Supabase project

Install dependencies:

```powershell
npm install
```

Create `.env.local` at the project root:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-key
```

Start the frontend:

```powershell
npm run dev
```

Open the local URL shown by Vite, usually `http://localhost:5173`.

Create a production build:

```powershell
npm run build
```

## Supabase setup

Run these SQL files from the Supabase SQL Editor, in this order. Every file can be run again safely.

1. `supabase/templates.sql` creates the templates table, its access policies and the `updated_at` trigger.
2. `supabase/cross_variables.sql` stores default values shared by all templates.
3. `supabase/default_template.sql` adds a personal sneaker resale starter template to new and existing accounts.
4. `supabase/inventory.sql` creates the inventory schema, access policies and transactional shipment functions.
5. `supabase/quantity-lots.sql` adds quantity splitting and full lot editing.
6. `supabase/inventory-integrity.sql` makes the database derive every item cost total and creates lots atomically. The workspace needs it to create or duplicate lots.
7. `supabase/shipment-arrival.sql` moves items and lots from "In transit" to "In stock" when they are added to a new import shipment.
8. `supabase/feedback.sql` creates the feedback table and allows public submissions without allowing public reads.
9. `supabase/delete_my_account.sql` creates the secure account deletion function used by the account settings panel.

On an existing project, run `templates.sql`, `inventory-integrity.sql` and `shipment-arrival.sql` once before deploying this version of the frontend. If your templates table already has policies with other names, they keep working alongside the new ones; delete the duplicates from **Authentication > Policies** if you prefer.

Enable email/password authentication in **Authentication > Providers**. Email confirmation can remain disabled during early testing, then be enabled before a public launch.

### Google sign-in

The sign-in and sign-up screens include **Continue with Google**, using Supabase OAuth. Enable the provider before using the button:

1. In Google Auth Platform, configure the consent screen and create an OAuth client of type **Web application**. Add the application origins (`https://adrafteo.com` and `http://localhost:5173` when testing locally).
2. Copy the callback URL shown on the Google provider page in Supabase into Google's **Authorized redirect URIs**. It normally looks like `https://<project-ref>.supabase.co/auth/v1/callback`; this is the Supabase callback, not the Adrafteo home page.
3. Enable **Google** under Supabase Authentication providers and enter the Google Client ID and Client Secret there. Never put the Client Secret in frontend code or `VITE_*` variables.
4. In Supabase **Authentication > URL Configuration**, set the production Site URL and allow `https://adrafteo.com/` and `http://localhost:5173/` as redirect URLs. Add each preview URL you intend to test.
5. While the Google app is in testing, add the intended testers in its Audience configuration; configure production access before opening sign-in to everyone.

The app returns to the current application's root URL and restores the Supabase session through the existing authentication listener. A new Google account receives its own default template through the existing database trigger. Cancelled or failed OAuth callbacks return to the sign-in screen with a retry message.

Setup reference: [Supabase Google sign-in documentation](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

## Features

- Landing page and free account creation
- Personal listing templates stored in Supabase
- Variables in listing titles and descriptions, such as `[Brand]` or `[Size]`
- Client-side advert generation with no AI or server compute required
- Copy-ready title and description, copied separately or together; "Mark as listed" right after generating from an item
- Inventory table: change an item's status in place, record a sale in a short dialog, filter by status or stale stock (unsold for 60+ days), sort by clicking column headers, press `/` to search
- Overview with next actions (to list, in transit, stale stock) that open the matching inventory filter
- Four colour palettes (Atelier, Ardoise, Sauge, Nuit dark mode), chosen in Account & preferences and saved on the device
- Confirmation dialogs for deletions and unsaved changes; short notifications after each save
- Account password change and permanent account deletion
- Feedback form stored in Supabase

## Claude connector (MCP)

Adrafteo is also a remote [MCP](https://modelcontextprotocol.io) server, so sellers can use their templates and inventory from Claude (or any MCP client). The connector URL is `https://adrafteo.com/mcp`.

**Tools.** Read-only: `get_inventory_overview`, `search_inventory`, `get_inventory_item`, `list_lots`, `list_import_shipments`, `list_templates`, `get_template`, `generate_listing`. Writes: `create_template`, `update_template` and `update_inventory_item` (status, platforms, target and sale prices, sale date, selling fees, condition, notes). There is no delete tool, and costs can only be changed in the app. All amounts are in EUR.

**How it works.** Supabase Auth is the OAuth 2.1 authorization server. Claude discovers it from `/.well-known/oauth-protected-resource/mcp`, registers itself, and sends the seller to `/oauth/consent`, where they sign in and allow or deny access. The access token Claude receives is a normal Supabase user token: `api/mcp.js` checks it and runs every query with it, so the existing Row Level Security policies apply. No secret key is used. Sellers can disconnect apps under **Account → Connected apps**.

Code: `mcp/server.js` (tools), `mcp/http.js` (OAuth discovery, token check, Streamable HTTP transport), `api/mcp.js` (Vercel Function), `src/pages/OAuthConsentPage.jsx` (consent screen).

### Setup (once)

1. Supabase → **Authentication → OAuth Server**: enable the OAuth server, set the authorization path to `/oauth/consent`, and enable **dynamic client registration** (Claude registers itself as a client).
2. Supabase → **Authentication → URL Configuration**: add `https://adrafteo.com/oauth/consent**` to the redirect URLs, so Google sign-in can return to the consent page.
3. Deploy. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are read by the function too. Optionally set `ADRAFTEO_PUBLIC_URL=https://adrafteo.com` if the site is served from several domains.
4. In Claude: **Settings → Connectors → Add custom connector**, URL `https://adrafteo.com/mcp`, then **Connect**.

To try it locally, run any MCP client (for example `npx @modelcontextprotocol/inspector`) against a preview deployment's `/mcp` URL.

## eBay Watch

The **Watch** tab alerts sellers when a new eBay.com listing matches a saved search (keywords, excluded words, price range in USD, condition, Buy It Now or auction, check frequency). Detected listings appear in a feed with **Ignore** and **Add to inventory** (prefills an item, converted to EUR).

**How it works.** Supabase `pg_cron` calls `POST /api/watch-run` every minute. The job claims the searches that are due, queries the official eBay Browse API (`sort=newlyListed`), and records listings in `watch_items` with a unique `(search_id, ebay_item_id)` key, so only listings never seen trigger an alert. The first check of a search, and the first check after its criteria change or it is resumed, records existing listings silently; listings created before the search started watching are ignored. Identical searches from several sellers share one eBay call. The job stays under `EBAY_DAILY_CALL_BUDGET`, pauses every call after an eBay `429`, backs off a failing search without blocking the others, and stretches intervals when the planned calls exceed the budget. Notifications go out through Web Push and Telegram, each switchable per seller; email is prepared in the notifier interface but not connected yet.

Code: `watch/` (eBay client, detection rules, job, notifiers, HTTP handlers), `api/watch-run.js`, `api/telegram-webhook.js`, `api/watch-test-notification.js`, `api/ebay-account-deletion.js`, `public/sw.js` (push service worker), `src/pages/WatchPage.jsx`, `src/hooks/useWatch.js`, `src/lib/watch.js` (rules shared by the page and the job). Free-plan limits (3 active searches, every 3 minutes at most) come from `watch_user_limits`; a row per seller overrides them.

### Setup (once)

1. **SQL.** Run `supabase/ebay_watch.sql`. In Supabase → **Database → Extensions**, enable `pg_cron` and `pg_net`. Store the job URL and secret in Vault (see the header of `supabase/ebay_watch_cron.sql`), then run that file.
2. **eBay.** On developer.ebay.com, create a **Production** keyset (App ID = `EBAY_CLIENT_ID`, Cert ID = `EBAY_CLIENT_SECRET`). Under **Alerts & Notifications → Marketplace Account Deletion**, enter `https://adrafteo.com/api/ebay-account-deletion` and the value of `EBAY_DELETION_VERIFICATION_TOKEN`, then save: eBay validates the endpoint immediately, so deploy with these variables first.
3. **Telegram.** Create a bot with @BotFather, set `TELEGRAM_BOT_TOKEN`, `VITE_TELEGRAM_BOT_USERNAME` and `TELEGRAM_WEBHOOK_SECRET`, deploy, then run `node --env-file=.env scripts/telegram-set-webhook.mjs`.
4. **Web Push.** Run `node scripts/generate-vapid-keys.mjs` and set `VITE_WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY` and `WEB_PUSH_SUBJECT` (`mailto:` address).
5. **Vercel.** Add every variable of `.env.example` (Production and Preview), including `SUPABASE_SERVICE_ROLE_KEY` and `WATCH_CRON_SECRET`, and redeploy (`VITE_*` values are read at build time).

Run one cycle from your machine with `node --env-file=.env scripts/watch-run-once.mjs`. Job logs (`[watch] ...` lines) are in Vercel → **Logs**; scheduler runs are in `cron.job_run_details` and `net._http_response`.

## Checks

```powershell
npm run lint          # ESLint
npm test              # unit tests
npm run test:sql      # SQL migrations and functions, in an in-memory PostgreSQL (PGlite)
npm run build
npm run test:built    # pre-rendered pages, sitemap and metadata
npm run test:browser  # Playwright with the installed Chrome
npm run check         # everything except the browser tests
```

GitHub Actions runs all of them on every push to `master` and on pull requests (`.github/workflows/ci.yml`).

## Deploy to Vercel

The repository includes `vercel.json` with an explicit static build configuration. Use the full `npm run build` command; running `vite build` alone does not generate the public pages or sitemap. The build output is `dist`, with no runtime rendering server. Vercel serves the generated pages and `404.html`; do not add a catch-all rewrite to `/index.html`, which would turn missing URLs into successful landing-page responses.

For everyday development, use `npm run dev`. If using `vercel dev`, the explicit `devCommand` runs npm and Vite binds to the `PORT` supplied by Vercel; Yarn is not required. Restart `vercel dev` after changing this configuration.

Import the GitHub repository into Vercel. Vercel detects Vite automatically.

Set these environment variables for Production, Preview, and Development:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
```

Use:

```text
Build command: npm run build
Output directory: dist
```

After deployment, add the Vercel URL in Supabase under **Authentication > URL Configuration**. Add both the site URL and the allowed redirect URL.

## Security notes

- Never commit `.env` or `.env.local`; `.env.example` lists every variable without values.
- Never expose a Supabase `service_role` key in the frontend. Only the eBay Watch server functions (`watch/repository.js`) use it, from `SUPABASE_SERVICE_ROLE_KEY`.
- The Supabase publishable key is designed to be used in the browser, with RLS protecting the data.
- Feedback is intentionally insert-only from the public application. Read feedback from the Supabase dashboard.
- `vercel.json` sends security headers on every page. The Content Security Policy starts in report-only mode: check the browser console for violations on the live site, then rename the header to `Content-Security-Policy` to enforce it.
- Cost totals (`purchase_price`, `final_price`) and shipment shares are computed by the database. The browser never sends `inbound_cost` or `lot_shipping_cost`.

## Current scope

Adrafteo is currently an early beta. Templates and feedback are persisted in Supabase, while advert text generation runs locally in the user's browser. There is no AI generation, billing, admin dashboard, or image hosting yet.

## Finding your way around the code

- `src/App.jsx`: connects the session, loaded data, navigation and save/delete actions.
- `src/pages/`: full screens (public pages, Overview, Inventory, Templates and the dedicated Import shipment page). Import page styles are scoped in `ShipmentPage.css`.
- `src/components/`: forms, cards and dialogs. For example, `ShipmentForm.jsx` handles the shipment form, and `InventoryItemForm.jsx` handles one item and `LotCreateForm.jsx` creates a lot (`InventoryQuantityForms.jsx` edits lots and splits quantities).
- `src/hooks/`: data and state used by `App.jsx`: `useInventory`, `useTemplates`, `usePreferences` (date format and currency, with the exchange rate locked when the currency is chosen) and `useWorkspaceView` (the section shown, kept in the URL as `/app?view=inventory`).
- `src/lib/workspace.js`: shared calculations, formatting, currency settings and template variable replacement.
- `src/lib/errors.js`: turns database and network errors into messages for sellers.
- `src/lib/supabase.js`: the Supabase client.
- `src/styles/workspace.css`: the workspace design system. Colours are tokens (`--accent`, `--surface`, `--status-sold`…) defined once per palette at the top; components only use tokens. Palettes are listed in `src/lib/theme.js`.
- `src/styles.css`: public website styles only (landing, guides, legal pages).
- `src/lib/statuses.js`: status order, labels, colours and stock age. `src/components/ui.jsx`: menus, notifications, confirmation dialog and status badges shared by every screen.
- `supabase/inventory.sql`: inventory schema, access policies and transactional shipment functions.

A component is a JavaScript function returning JSX (HTML-like markup). `export` makes a component available to another file; `import` brings it into that file. `App.jsx` passes values and callbacks to components through props. To change a field, start in its form component; to change a calculation, start in `workspace.js`.

Sale costs are monetary totals: marketplace commission plus shipping to the buyer paid by the seller. For a sale of 100 with a 13% commission and 5 shipping, enter 18. Acquisition shipping is included in purchase cost instead. A shipment must contain only additional acquisition costs that were not already entered on the item.

### Split quantities and edit lots

After installing `supabase/inventory.sql`, run `supabase/quantity-lots.sql` in Supabase SQL Editor (also required for existing installations).

Use **Split quantity** on any inventory row with more than one unit to separate units with another status, such as Kept or Sold. Acquisition costs, shipment fees and existing sale amounts are divided by physical quantity rather than duplicated. Shipment quantities remain whole units; an accounting cost share can have zero shipped units. Deleting a shipment removes its exact costs from both rows. Enter the actual sale amount on the sold row after splitting when needed.

Use a lot's **Edit** action to edit, add or remove sub-items. Goods, lot delivery and each shipment's existing share of this lot are redistributed by physical quantity on save, including newly added rows. Removing an item preserves its shipment fees within the lot; individual delivery and sale details belonging to the removed item are deleted. Changes elsewhere in the same shipment are unaffected. Shipment allocation quantities are redistributed in whole units and capped to the lot's available physical units when quantities shrink; total fees never shrink. A cost-only allocation can have zero shipped units. Previews include the redistributed shipment fees and final prices, and removals can be undone before saving. Changes are saved together or rolled back together. Inventory and overview counters show physical units. Re-run `supabase/quantity-lots.sql` to install the updated RPCs and allow zero-quantity accounting shares.

### Import shipment costs

Use **Inventory > Import shipment** to manage import delivery, VAT and forwarding costs. Saving the shipment moves the selected rows that were "In transit" (and their lots) to "In stock" (requires `supabase/shipment-arrival.sql`). Select items or lots and their physical quantities, then enter delivery and any optional fees. Each row previews its current total cost, added fees and new final cost. If only some units travel, those new fees are added to the inventory row total; the preview also includes the other units on that row.

Automatic VAT uses `sum(base_purchase_price / quantity * selected_quantity) × VAT rate`. Individual seller-to-forwarder delivery, allocated lot shipping and all shipment costs are excluded from this default base. The page displays the base and formula. A custom taxable base or an invoice VAT amount can be entered explicitly instead. Included VAT and additional delivery/forwarding fees are then shared proportionally to goods value, equally per physical unit, or manually according to the selected allocation method. Existing acquisition delivery is never prefilled as a new shipment charge.

## Validation

### Public website and SEO

The public website stays in English for V1. Its React pages are rendered to static HTML during the build and hydrated in the browser. Marketing pages do not load the Supabase client or wait for authentication. The workspace is available at `/app` and is marked `noindex`; the public root remains the marketing home even for returning users. Existing Supabase OAuth and confirmation callbacks to the root are preserved and handled by the workspace, so the current root redirect allowlist remains valid.

Public routes include `/pricing`, `/faq`, `/listing-templates`, `/reseller-inventory`, `/reseller-profit-tracking`, two `/guides/` articles, and `/legal`, `/privacy`, `/terms`. Legal pages are accessible but marked `noindex`. Public content and FAQ answers are defined in `src/lib/public-content.js`; the same FAQ data generates the visible answers and JSON-LD. `scripts/build.mjs` generates per-page metadata, canonical URLs, social cards and the sitemap. Optional `public/llms.txt` summarises the published content; it does not guarantee discovery by AI search engines.

The canonical origin is currently `https://adrafteo.com`. Confirm this domain in Vercel and configure redirects for domain aliases there. When adding or changing public pages, update the route definitions and rebuild. Keep robots.txt permissive for indexable content; never use it as an access-control mechanism for private data.

After building, run `node tests/seo-built.mjs` to validate rendered content, metadata, sitemap membership, FAQ schemas, internal links, social-image dimensions and the published profit example. `node tests/seo-browser.mjs` uses the temporary Playwright module described below to inspect the built pages without JavaScript, mobile overflow, hydration, normal navigation, sign-in screens, root OAuth cancellation and a static 404 response. This runner uses the real Vite production-preview server; production Vercel routing still needs a post-deployment check.

Before launch, verify page status codes, HTML and canonical URLs on the deployed domain, test real OAuth with the configured Google provider, inspect pages in Search Console and submit `/sitemap.xml`. Check social previews on the target platforms and measure mobile Core Web Vitals using production traffic; local browser checks do not establish field performance or indexing. Search Console/Bing access and acquisition analytics are not configured by this change.

Run `npm test` for the business regression suite and `npm run build` for a production compilation.

The SQL regression runner uses a temporary PGlite installation (PostgreSQL in memory). It does not connect to Supabase or change application dependencies. From PowerShell:

```powershell
npm install --prefix "$env:TEMP/adrafteo-sql-validation" --no-save --package-lock=false --ignore-scripts @electric-sql/pglite
$env:ADRAFTEO_PGLITE_MODULE = "$env:TEMP/adrafteo-sql-validation/node_modules/@electric-sql/pglite/dist/index.js"
node tests/inventory-sql.mjs
node tests/quantity-lots-sql.mjs
```

The import-page browser regression runner uses local Chrome and temporary Playwright tooling. It runs against fictitious inventory and never connects to Supabase:

```powershell
npm.cmd install --prefix "$env:TEMP/adrafteo-browser-validation" --no-save --package-lock=false --ignore-scripts playwright
$env:ADRAFTEO_PLAYWRIGHT_MODULE = "$env:TEMP/adrafteo-browser-validation/node_modules/playwright/index.mjs"
node tests/import-shipment-browser.mjs
node tests/auth-browser.mjs
node tests/quantity-lots-browser.mjs
```

Desktop and mobile screenshots are written to the temporary `adrafteo-browser-validation` folder. Set `ADRAFTEO_BROWSER_EXECUTABLE` to use another installed Chromium browser.

The authentication browser runner uses a simulated Supabase client to check Google OAuth requests, errors, cancellation callbacks and email registration. A live Google sign-in still needs verification after provider configuration.

Before deploying the updated frontend, run `supabase/inventory.sql` in the Supabase SQL Editor to install the shipment RPCs and lot-shipping allocation triggers. This adds an allocated lot shipping share to each item and recalculates existing lot totals. Re-running the script recomputes shares rather than adding them again. Shipping is shared per physical unit: a line of quantity 2 receives twice the share of a line of quantity 1. Item final prices include their base purchase price, individual acquisition shipping, allocated lot shipping and shipment costs. The lot total is the sum of its item final prices.

Review any past shipment in which the same acquisition shipping may have been entered twice; that separate historical duplication cannot be identified automatically.
