import { pathToFileURL, fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const { chromium } = await import(
  process.env.ADRAFTEO_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ADRAFTEO_PLAYWRIGHT_MODULE).href : 'playwright'
)

// In-memory Supabase: records every call in window.__calls so the test can inspect payloads.
const mockId = '\0virtual:workspace-supabase'
const mock = `
const user = { id: 'user-1', email: 'seller@example.com' }
const db = {
  templates: [{ id: 't1', user_id: 'user-1', name: 'Sneakers', title: '[Brand]', content: 'Size [Size]', created_at: '2026-01-01', updated_at: '2026-01-01' }],
  cross_variables: [],
  inventory_items: [{ id: 'i1', user_id: 'user-1', lot_id: null, name: 'Jordan 1', quantity: 1, status: 'in_stock', platforms: [], base_purchase_price: 100, seller_to_forwarder_cost: 8, lot_shipping_cost: 0, inbound_cost: 12, purchase_price: 120, final_price: 120, selling_fees: 0, created_at: '2026-01-01', updated_at: '2026-01-01' }],
}
window.__calls = []
let listener = () => {}
window.__refreshToken = () => listener('TOKEN_REFRESHED', { user: { ...user }, access_token: String(Math.random()) })
const snapshot = () => ({ items: db.inventory_items, lots: [], shipments: [], allocations: [] })
function query(table) {
  const call = { table, op: 'select' }
  window.__calls.push(call)
  const builder = {
    select() { return builder }, eq() { return builder }, order() { return builder }, in() { return builder },
    single() { call.single = true; return builder },
    insert(payload) { call.op = 'insert'; call.payload = payload; return builder },
    update(payload) { call.op = 'update'; call.payload = payload; return builder },
    delete() { call.op = 'delete'; return builder },
    then(resolve) {
      let data = db[table] ?? []
      if (call.op === 'insert') { data = { ...call.payload, id: 'new-' + window.__calls.length, created_at: '2026-02-01', updated_at: '2026-02-01' }; db[table] = [data, ...(db[table] ?? [])] }
      else if (call.single) data = data[0]
      return Promise.resolve({ data, error: null }).then(resolve)
    },
  }
  return builder
}
export const supabase = {
  auth: {
    async getSession() { return { data: { session: { user } } } },
    onAuthStateChange(callback) { listener = callback; return { data: { subscription: { unsubscribe() {} } } } },
    async signOut() {},
  },
  from: query,
  async rpc(name, params) { window.__calls.push({ rpc: name, params }); return { data: snapshot(), error: null } },
}`

const fixtureId = '\0virtual:workspace-preview.jsx'
const fixture = `import React from 'react';import {createRoot} from 'react-dom/client';import App from '/src/App.jsx';import '/src/styles.css';
createRoot(document.getElementById('root')).render(React.createElement(App));`

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'workspace-fixture',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'virtual:workspace-preview.jsx') return fixtureId
      if (id.endsWith('/lib/supabase') || id.endsWith('/lib/supabase.js')) return mockId
    },
    load(id) {
      if (id === mockId) return mock
      if (id === fixtureId) return fixture
    },
  }],
})
server.middlewares.use('/__workspace-preview', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/html')
    res.end(await server.transformIndexHtml('/__workspace-preview', '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:workspace-preview.jsx"></script></body></html>'))
  } catch (error) { next(error) }
})

let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const dialogs = []
  let acceptDialog = false
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message())
    return acceptDialog ? dialog.accept() : dialog.dismiss()
  })
  const calls = () => page.evaluate(() => window.__calls)
  const base = `http://127.0.0.1:${server.httpServer.address().port}/__workspace-preview`

  // The section comes from the URL and survives a reload.
  await page.goto(`${base}?view=templates`)
  await page.getByRole('heading', { name: 'Structured Listing Templates' }).waitFor()
  assert.equal((await calls()).filter((call) => call.rpc === 'inventory_workspace_snapshot').length, 1, 'inventory loads in one request')
  console.log('PASS: section restored from the URL; inventory loaded with a single snapshot')

  // A token refresh keeps the same account: nothing is reloaded.
  const before = (await calls()).length
  await page.evaluate(() => window.__refreshToken())
  await page.waitForTimeout(200)
  assert.equal((await calls()).length, before, 'token refresh triggers no request')
  console.log('PASS: token refresh does not reload workspace data')

  // Deleting a template asks first.
  await page.getByRole('button', { name: 'Delete Sneakers' }).click()
  assert.match(dialogs.at(-1), /Delete the template "Sneakers" permanently/)
  assert.equal((await calls()).some((call) => call.table === 'templates' && call.op === 'delete'), false, 'cancel keeps the template')
  acceptDialog = true
  await page.getByRole('button', { name: 'Delete Sneakers' }).click()
  await page.getByRole('heading', { name: 'No templates yet' }).waitFor()
  acceptDialog = false
  console.log('PASS: template deletion requires confirmation')

  // Navigation updates the URL and the back button returns to the previous section.
  await page.getByRole('button', { name: 'Inventory', exact: true }).click()
  await page.getByRole('heading', { name: 'Inventory Registry' }).waitFor()
  assert.match(page.url(), /view=inventory/)
  await page.goBack()
  await page.getByRole('heading', { name: 'Structured Listing Templates' }).waitFor()
  await page.goForward()
  await page.getByRole('heading', { name: 'Inventory Registry' }).waitFor()
  console.log('PASS: sections are bookmarkable and work with back/forward')

  // A duplicated item starts without the original shipment costs.
  await page.getByRole('button', { name: 'Duplicate', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add inventory item' })
  await dialog.waitFor()
  assert.equal(await dialog.getByLabel('Item name').inputValue(), 'Jordan 1 (copy)')

  // Unsaved edits are protected from a backdrop click; Escape asks too.
  await dialog.getByLabel('Item name').fill('Jordan 1 copy edited')
  await page.mouse.click(5, 5)
  assert.match(dialogs.at(-1), /unsaved changes/)
  await dialog.waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor()
  assert.equal(await dialog.count(), 1, 'dismissed confirmations keep the form open')

  await dialog.getByRole('button', { name: 'Add item' }).click()
  await page.waitForFunction(() => window.__calls.some((call) => call.table === 'inventory_items' && call.op === 'insert'))
  const insert = (await calls()).find((call) => call.table === 'inventory_items' && call.op === 'insert').payload
  for (const field of ['id', 'lot_id', 'inbound_cost', 'lot_shipping_cost', 'created_at', 'updated_at']) {
    assert.equal(field in insert, false, `${field} is not copied`)
  }
  assert.equal(insert.user_id, 'user-1')
  assert.equal(insert.purchase_price, 108, 'cost = goods + acquisition shipping only')
  console.log('PASS: duplicated items drop shipment and lot costs; unsaved edits are protected')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
