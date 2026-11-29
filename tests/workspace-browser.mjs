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
  templates: [{ id: 't1', user_id: 'user-1', name: 'Sneakers', title: '[Brand]', content: 'Size [Size]', created_at: '2026-01-01', updated_at: '2026-01-01' }, { id: 't2', user_id: 'user-1', name: 'Boots', title: '[Brand]', content: 'Size [Size]', created_at: '2026-01-01', updated_at: '2026-01-01' }],
  cross_variables: [],
  inventory_items: [{ id: 'i1', user_id: 'user-1', lot_id: null, template_id: 't2', name: 'Jordan 1', quantity: 1, status: 'in_stock', platforms: [], base_purchase_price: 100, seller_to_forwarder_cost: 8, lot_shipping_cost: 0, inbound_cost: 12, purchase_price: 120, final_price: 120, selling_fees: 0, created_at: '2026-01-01', updated_at: '2026-01-01' }],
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
const fixture = `import React from 'react';import {createRoot} from 'react-dom/client';import App from '/src/App.jsx';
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
  await page.getByRole('heading', { name: 'Templates', exact: true }).waitFor()
  assert.equal((await calls()).filter((call) => call.rpc === 'inventory_workspace_snapshot').length, 1, 'inventory loads in one request')
  console.log('PASS: section restored from the URL; inventory loaded with a single snapshot')

  // A token refresh keeps the same account: nothing is reloaded.
  const before = (await calls()).length
  await page.evaluate(() => window.__refreshToken())
  await page.waitForTimeout(200)
  assert.equal((await calls()).length, before, 'token refresh triggers no request')
  console.log('PASS: token refresh does not reload workspace data')

  // Deleting a template asks first, in a dialog naming the action.
  const deleteTemplate = async () => {
    await page.getByRole('button', { name: 'More actions for Sneakers' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('dialog', { name: 'Delete this template?' }).waitFor()
  }
  await deleteTemplate()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  assert.equal((await calls()).some((call) => call.table === 'templates' && call.op === 'delete'), false, 'cancel keeps the template')
  await deleteTemplate()
  await page.getByRole('button', { name: 'Delete template' }).click()
  await page.getByText('Template deleted').waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Sneakers' }).count(), 0, 'the deleted card is gone')
  console.log('PASS: template deletion requires confirmation and confirms with a toast')

  // Navigation updates the URL and the back button returns to the previous section.
  await page.getByRole('button', { name: 'Inventory', exact: true }).click()
  await page.getByRole('heading', { name: 'Inventory', exact: true }).waitFor()
  assert.match(page.url(), /view=inventory/)
  await page.goBack()
  await page.getByRole('heading', { name: 'Templates', exact: true }).waitFor()
  await page.goForward()
  await page.getByRole('heading', { name: 'Inventory', exact: true }).waitFor()
  console.log('PASS: sections are bookmarkable and work with back/forward')

  // Generating from an item prefills it and offers to mark it as listed.
  await page.getByRole('button', { name: 'Generate', exact: true }).first().click()
  const generator = page.getByRole('dialog', { name: 'Listing for Jordan 1' })
  await generator.waitFor()
  await generator.getByText('2 of 2 variables to fill').waitFor()
  await generator.getByLabel('Brand').fill('Nike')
  assert.equal(await generator.getByLabel('Generated listing title').innerText(), 'Nike')

  // Leaving the tab and coming back (Supabase refreshes the session) keeps what was typed.
  await page.evaluate(() => {
    window.__refreshToken()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  await page.waitForTimeout(200)
  assert.equal(await generator.getByLabel('Brand').inputValue(), 'Nike', 'typed values survive a tab switch')

  await generator.getByRole('button', { name: 'Mark as listed and close' }).click()
  await generator.waitFor({ state: 'detached' })
  await page.getByText('“Jordan 1” moved to Listed').waitFor()
  let update = (await calls()).filter((call) => call.table === 'inventory_items' && call.op === 'update').at(-1).payload
  assert.equal(update.status, 'listed')
  console.log('PASS: generator keeps typed values across tab switches; "Mark as listed" saves and closes')

  // Status changes in place; "Sold" asks for the sale details first.
  await page.getByLabel('Status of Jordan 1').selectOption('to_list')
  await page.waitForFunction(() => window.__calls.filter((call) => call.table === 'inventory_items' && call.op === 'update').length > 1)
  update = (await calls()).filter((call) => call.table === 'inventory_items' && call.op === 'update').at(-1).payload
  assert.equal(update.status, 'to_list')
  await page.getByText('“Jordan 1” moved to To list').waitFor()
  await page.getByLabel('Status of Jordan 1').selectOption('sold')
  const sale = page.getByRole('dialog', { name: 'Mark as sold' })
  await sale.waitFor()
  await sale.getByLabel(/Sale price/).fill('150')
  await sale.getByRole('button', { name: 'Mark as sold' }).click()
  await sale.waitFor({ state: 'detached' })
  update = (await calls()).filter((call) => call.table === 'inventory_items' && call.op === 'update').at(-1).payload
  assert.equal(update.status, 'sold')
  assert.equal(update.sale_price, 150)
  assert.match(update.sale_date, /^\d{4}-\d{2}-\d{2}$/, 'sale date defaults to today')
  console.log('PASS: status changes in place; selling opens a quick sale dialog')

  // A duplicated item starts without the original shipment costs.
  await page.getByRole('button', { name: 'More actions for Jordan 1' }).click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add item' })
  await dialog.waitFor()
  assert.equal(await dialog.getByLabel('Item name').inputValue(), 'Jordan 1 (copy)')

  // Unsaved edits are protected from a backdrop click; Escape asks too.
  await dialog.getByLabel('Item name').fill('Jordan 1 copy edited')
  await page.mouse.click(5, 5)
  await page.getByRole('dialog', { name: 'Discard your changes?' }).waitFor()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Discard your changes?' }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await dialog.count(), 1, 'dismissed confirmations keep the form open')

  // Leboncoin is built in; any other platform can be added on the spot.
  await dialog.getByText('Leboncoin', { exact: true }).click()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByLabel('New platform name').fill('Draft')
  await page.keyboard.press('Escape')
  assert.equal(await dialog.count(), 1, 'Escape cancels the new platform, not the dialog')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByLabel('New platform name').fill('Vide-grenier')
  await page.keyboard.press('Enter')
  assert.equal(await dialog.getByLabel('Vide-grenier').isChecked(), true, 'a new platform is selected')

  await dialog.getByRole('button', { name: 'Add item' }).click()
  await page.waitForFunction(() => window.__calls.some((call) => call.table === 'inventory_items' && call.op === 'insert'))
  const insert = (await calls()).find((call) => call.table === 'inventory_items' && call.op === 'insert').payload
  for (const field of ['id', 'lot_id', 'inbound_cost', 'lot_shipping_cost', 'created_at', 'updated_at']) {
    assert.equal(field in insert, false, `${field} is not copied`)
  }
  assert.equal(insert.user_id, 'user-1')
  assert.equal(insert.purchase_price, 108, 'cost = goods + acquisition shipping only')
  assert.deepEqual(insert.platforms, ['Leboncoin', 'Vide-grenier'])
  await dialog.waitFor({ state: 'detached' })
  console.log('PASS: duplicated items drop shipment and lot costs; unsaved edits are protected; Leboncoin and custom platforms are saved')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
