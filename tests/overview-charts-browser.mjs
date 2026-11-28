import { pathToFileURL, fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const { chromium } = await import(process.env.ADRAFTEO_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ADRAFTEO_PLAYWRIGHT_MODULE).href : 'playwright')
const fixtureId = '\0virtual:overview-charts.jsx'
const fixture = `import React from 'react';import {createRoot} from 'react-dom/client';import {OverviewPage} from '/src/pages/OverviewPage.jsx';import '/src/styles.css';
const date=new Date().toISOString().slice(0,10);
const items=[{id:'a',name:'Arrived',status:'in_stock',purchase_date:date,purchase_price:100},{id:'b',name:'Transit',status:'in_transit',purchase_date:date,purchase_price:100},{id:'c',name:'Sold',status:'sold',purchase_date:date,purchase_price:60,sale_date:date,sale_price:100,selling_fees:10},{id:'d',name:'Older',status:'kept',purchase_date:'2019-01-01',purchase_price:1}];
createRoot(document.getElementById('root')).render(React.createElement('main',{className:'app-shell'},React.createElement(OverviewPage,{items,templates:[],lots:[],shipments:[{id:'s',shipment_date:date,forwarder_to_home:30}],allocations:[{item_id:'a',shipment_id:'s',allocated_cost:30}],onOpenTemplates:()=>{},onOpenInventory:()=>{}})));`
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), appType: 'custom', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'overview-fixture', resolveId(id) { if (id === 'virtual:overview-charts.jsx') return fixtureId }, load(id) { if (id === fixtureId) return fixture } }] })
server.middlewares.use('/__overview', async (request, response, next) => {
  try {
    response.setHeader('Content-Type', 'text/html')
    response.end(await server.transformIndexHtml('/__overview', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:overview-charts.jsx"></script></body></html>'))
  } catch (error) { next(error) }
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__overview`)
  await page.getByRole('heading', { name: 'Cash flow', exact: true }).waitFor()
  assert.equal(await page.locator('.comparison-chart__arrival-value').innerText(), 'Arrived €161.00')
  const tick = await page.locator('.comparison-chart__arrival-tick').boundingBox()
  const track = await page.locator('.comparison-chart__spent .comparison-chart__track').boundingBox()
  assert.ok(Math.abs(tick.x + 1 - (track.x + track.width * 161 / 261)) < 2)
  assert.match(await page.locator('.cash-flow-summary').innerText(), /€270.00/)
  assert.equal(await page.locator('.cash-flow-period').count(), 12)
  await page.locator('.cash-flow-period').last().focus()
  assert.match(await page.locator('.cash-flow-detail').innerText(), /Out €270.00/)
  await page.getByLabel('Cash flow interval').selectOption('month')
  assert.equal(await page.getByLabel('Cash flow interval').inputValue(), 'month')
  assert.match(await page.locator('.cash-flow-summary').innerText(), /€270.00/)
  await page.getByRole('button', { name: 'Previous cash flow periods' }).click()
  assert.match(await page.locator('.cash-flow-summary').innerText(), /€0.00/)
  await page.getByRole('button', { name: 'Next cash flow periods' }).click()
  assert.match(await page.locator('.cash-flow-summary').innerText(), /€270.00/)
  await page.locator('.cash-flow-section').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(tmpdir(), 'adrafteo-cashflow-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.locator('.cash-flow-scroll').evaluate((element) => { element.scrollLeft = element.scrollWidth })
  await page.locator('.cash-flow-period').last().click()
  assert.match(await page.locator('.cash-flow-detail').innerText(), /In €100.00/)
  await page.screenshot({ path: join(tmpdir(), 'adrafteo-cashflow-mobile.png'), fullPage: true })
  assert.deepEqual(errors, [])
  console.log('PASS: arrived marker, cash flow totals, weekly/monthly switch, history, keyboard/touch details and mobile overflow')
} finally {
  if (browser) await browser.close()
  await server.close()
}
