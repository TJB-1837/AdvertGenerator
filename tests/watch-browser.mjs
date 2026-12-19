import { pathToFileURL, fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const { chromium } = await import(
  process.env.ADRAFTEO_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ADRAFTEO_PLAYWRIGHT_MODULE).href : 'playwright'
)

// In-memory Supabase with the eBay Watch tables; every call lands in window.__calls.
const mockId = '\0virtual:watch-supabase'
const mock = `
const user = { id: 'user-1', email: 'seller@example.com' }
const now = Date.now()
const minutesAgo = (minutes) => new Date(now - minutes * 60000).toISOString()
const db = {
  templates: [], cross_variables: [], inventory_items: [],
  watch_searches: [
    { id: 's1', user_id: 'user-1', name: 'Halo Mega', keywords: 'halo mega bloks', excluded_words: ['lot'], min_price: 10, max_price: 150, condition: 'used', buying_option: 'any', check_interval_minutes: 3, is_active: true, notify: true, baseline_at: minutesAgo(30), last_checked_at: minutesAgo(1), last_error: null, created_at: '2026-12-01' },
    { id: 's2', user_id: 'user-1', name: 'Master Chief', keywords: 'master chief helmet', excluded_words: [], min_price: null, max_price: null, condition: 'any', buying_option: 'auction', check_interval_minutes: 10, is_active: false, notify: false, baseline_at: null, last_checked_at: null, last_error: null, created_at: '2026-12-02' },
  ],
  watch_items: [
    { id: 'w1', user_id: 'user-1', search_id: 's1', ebay_item_id: 'v1|1|0', title: 'Halo Mega Bloks UNSC Pelican Gunship 97014 complete', price: 100, currency: 'USD', shipping_cost: 20, image_url: null, item_url: 'https://www.ebay.com/itm/1', condition: 'Used', buying_options: ['FIXED_PRICE'], status: 'new', first_seen_at: minutesAgo(4) },
    { id: 'w2', user_id: 'user-1', search_id: 's1', ebay_item_id: 'v1|2|0', title: 'Halo Mega Construx Warthog', price: 35, currency: 'USD', shipping_cost: null, image_url: null, item_url: 'https://www.ebay.com/itm/2', condition: 'Used', buying_options: ['AUCTION'], auction_end_at: new Date(now + 3 * 3600000).toISOString(), status: 'new', first_seen_at: minutesAgo(12) },
    { id: 'w3', user_id: 'user-1', search_id: 's1', ebay_item_id: 'v1|3|0', title: 'Halo Mega Spartan pack', price: 15, currency: 'USD', shipping_cost: 0, image_url: null, item_url: 'https://www.ebay.com/itm/3', condition: 'New', buying_options: ['FIXED_PRICE'], status: 'ignored', first_seen_at: minutesAgo(90) },
  ],
  watch_push_subscriptions: [],
}
const settings = { user_id: 'user-1', delivery_country: 'US', delivery_postal_code: '19720', delivery_is_forwarder: true, telegram_enabled: false, push_enabled: false, telegram_chat_id: null }
window.__calls = []
window.__db = db
const snapshot = () => ({ items: db.inventory_items, lots: [], shipments: [], allocations: [] })
function query(table) {
  const call = { table, op: 'select', filters: [] }
  window.__calls.push(call)
  const builder = {
    select() { return builder }, order() { return builder }, limit() { return builder },
    eq(column, value) { call.filters.push([column, value]); return builder },
    in(column, values) { call.filters.push([column, values]); return builder },
    single() { call.single = true; return builder },
    insert(payload) { call.op = 'insert'; call.payload = payload; return builder },
    update(payload) { call.op = 'update'; call.payload = payload; return builder },
    delete() { call.op = 'delete'; return builder },
    then(resolve) {
      let data = table === 'watch_settings' ? [settings] : db[table] ?? []
      if (call.op === 'insert') {
        data = { ...call.payload, id: 'new-' + window.__calls.length, created_at: '2026-12-06', updated_at: '2026-12-06' }
        db[table] = [data, ...(db[table] ?? [])]
      } else if (call.op === 'update') {
        const ids = call.filters.find(([column]) => column === 'id')?.[1]
        const match = (row) => ids === undefined || (Array.isArray(ids) ? ids.includes(row.id) : row.id === ids)
        if (table === 'watch_settings') Object.assign(settings, call.payload)
        else data.forEach((row) => match(row) && Object.assign(row, call.payload))
        data = data.filter(match)
      }
      if (call.single && Array.isArray(data)) data = data[0]
      return Promise.resolve({ data, error: null }).then(resolve)
    },
  }
  return builder
}
export const supabase = {
  auth: {
    async getSession() { return { data: { session: { user, access_token: 'token' } } } },
    onAuthStateChange(callback) { return { data: { subscription: { unsubscribe() {} } } } },
    async signOut() {},
  },
  from: query,
  async rpc(name, params) {
    window.__calls.push({ rpc: name, params })
    if (name === 'ensure_watch_settings') return { data: settings, error: null }
    if (name === 'watch_status') return { data: { max_active_searches: 3, min_interval_minutes: 3, load_factor: 1, paused_until: null }, error: null }
    if (name === 'create_telegram_link_code') return { data: 'a'.repeat(32), error: null }
    return { data: snapshot(), error: null }
  },
}`

const fixtureId = '\0virtual:watch-preview.jsx'
const fixture = `import React from 'react';import {createRoot} from 'react-dom/client';import App from '/src/App.jsx';
createRoot(document.getElementById('root')).render(React.createElement(App));`

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  define: { 'import.meta.env.VITE_TELEGRAM_BOT_USERNAME': JSON.stringify('AdrafteoBot') },
  plugins: [{
    name: 'watch-fixture',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'virtual:watch-preview.jsx') return fixtureId
      if (id.endsWith('/lib/supabase') || id.endsWith('/lib/supabase.js')) return mockId
    },
    load(id) {
      if (id === mockId) return mock
      if (id === fixtureId) return fixture
    },
  }],
})
server.middlewares.use('/__watch-preview', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/html')
    res.end(await server.transformIndexHtml('/__watch-preview', '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:watch-preview.jsx"></script></body></html>'))
  } catch (error) { next(error) }
})

const screenshots = process.env.ADRAFTEO_SCREENSHOT_DIR
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // No live exchange rate in tests: the fallback rate is used.
  await page.route('https://api.frankfurter.app/**', (route) => route.fulfill({ json: { rates: { EUR: 0.9 } } }))
  const calls = () => page.evaluate(() => window.__calls)
  const base = `http://127.0.0.1:${server.httpServer.address().port}/__watch-preview`

  await page.goto(`${base}?view=watch`)
  await page.getByRole('heading', { name: 'Watch', exact: true }).waitFor()
  await page.getByText('Halo Mega Bloks UNSC Pelican').waitFor()
  assert.equal(await page.locator('.ws-nav .ws-nav__count').innerText(), '2', 'the tab shows the number of new listings')
  assert.equal(await page.getByText('1 of 3 active').count(), 1)
  assert.equal(await page.getByText('Halo Mega Spartan pack').count(), 0, 'ignored listings are hidden from the New filter')
  await page.getByText('$100.00').first().waitFor()
  await page.getByText('+ $20.00 shipping').waitFor()
  await page.getByText(/Auction · 2 h|Auction · 3 h/).waitFor()
  await page.getByText('Notifications are off').waitFor()
  if (screenshots) await page.screenshot({ path: `${screenshots}/watch-desktop.png`, fullPage: true })
  console.log('PASS: the Watch tab lists searches, new listings and the badge')

  // Validation happens before anything is saved, then the row is inserted.
  await page.getByRole('button', { name: 'New search' }).click()
  const form = page.getByRole('dialog', { name: 'New eBay search' })
  await form.waitFor()
  if (screenshots) await page.screenshot({ path: `${screenshots}/watch-form.png` })
  await form.getByLabel('Keywords').fill('halo')
  await form.getByLabel('Minimum price ($)').fill('200')
  await form.getByLabel('Maximum price ($)').fill('100')
  await form.getByRole('button', { name: 'Start watching' }).click()
  await form.getByText('The minimum price is higher than the maximum price.').waitFor()
  assert.equal((await calls()).some((call) => call.table === 'watch_searches' && call.op === 'insert'), false)
  await form.getByLabel('Maximum price ($)').fill('')
  await form.getByLabel('Words to exclude').fill('Lot, custom')
  await form.getByRole('button', { name: 'Start watching' }).click()
  await page.getByText('Watching “halo” — first check within a minute').waitFor()
  const insert = (await calls()).find((call) => call.table === 'watch_searches' && call.op === 'insert')
  assert.deepEqual(insert.payload, { name: 'halo', keywords: 'halo', excluded_words: ['lot', 'custom'], min_price: 200, max_price: null, condition: 'any', buying_option: 'any', check_interval_minutes: 3, is_active: true, notify: true, title_must_match: true, user_id: 'user-1' })
  console.log('PASS: a new search is validated and saved')

  // Ignoring is undoable.
  await page.locator('.watch-listing', { hasText: 'Warthog' }).getByRole('button', { name: 'Ignore' }).click()
  await page.getByText('Listing ignored').waitFor()
  assert.equal(await page.getByText('Halo Mega Construx Warthog').count(), 0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByText('Halo Mega Construx Warthog').waitFor()
  console.log('PASS: ignoring a listing can be undone')

  // Add to inventory: converted, shipping to the forwarder field, then marked added.
  await page.locator('.watch-listing', { hasText: 'Pelican' }).getByRole('button', { name: 'Add to inventory' }).click()
  const itemForm = page.getByRole('dialog', { name: 'Add item' })
  await itemForm.getByText('Prefilled from the eBay listing').waitFor()
  assert.equal(await itemForm.getByLabel('Item name').inputValue(), 'Halo Mega Bloks UNSC Pelican Gunship 97014 complete')
  assert.equal(await itemForm.getByLabel(/Purchase price/).inputValue(), '90.00')
  assert.equal(await itemForm.getByLabel(/Shipping cost/).inputValue(), '18.00')
  assert.match(await itemForm.getByLabel('Notes').inputValue(), /https:\/\/www\.ebay\.com\/itm\/1/)
  if (screenshots) await page.screenshot({ path: `${screenshots}/watch-add-to-inventory.png` })
  await itemForm.getByRole('button', { name: 'Add item' }).click()
  await page.getByText(/“Halo Mega Bloks UNSC Pelican.*” added/).waitFor()
  const marked = (await calls()).find((call) => call.table === 'watch_items' && call.op === 'update' && call.payload.status === 'added')
  assert.ok(marked, 'the listing is marked as added')
  assert.match(String(marked.payload.inventory_item_id), /^new-/)
  const insertedItem = (await calls()).find((call) => call.table === 'inventory_items' && call.op === 'insert')
  assert.equal(insertedItem.payload.status, 'in_transit')
  assert.equal(insertedItem.payload.base_purchase_price, 90)
  assert.equal(insertedItem.payload.seller_to_forwarder_cost, 18)
  console.log('PASS: adding a listing prefills a converted inventory item and marks it added')

  // Settings: separate channels, Telegram link, email not available yet.
  await page.getByRole('button', { name: /^Notifications/ }).click()
  const settings = page.getByRole('dialog', { name: 'Watch settings' })
  await settings.waitFor()
  assert.equal(await settings.getByRole('switch', { name: 'Email' }).isDisabled(), true)
  assert.equal(await settings.getByRole('switch', { name: 'Telegram' }).isDisabled(), true, 'Telegram needs a linked chat first')
  await settings.getByRole('button', { name: 'Connect Telegram' }).click()
  const link = settings.getByRole('link', { name: 'Open Telegram and press Start' })
  assert.equal(await link.getAttribute('href'), `https://t.me/AdrafteoBot?start=${'a'.repeat(32)}`)
  assert.equal(await settings.getByLabel('Postal code').inputValue(), '19720')
  if (screenshots) await page.screenshot({ path: `${screenshots}/watch-settings.png` })
  console.log('PASS: settings show each channel separately with Telegram linking')
  await settings.getByRole('button', { name: 'Done' }).click()

  // Mobile: one column and a fourth tab in the bottom bar.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.ws-tabbar').getByRole('button', { name: /Watch/ }).waitFor()
  if (screenshots) await page.screenshot({ path: `${screenshots}/watch-mobile.png`, fullPage: true })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `no horizontal scroll on mobile (${overflow}px)`)
  console.log('PASS: the Watch page fits a phone screen')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
