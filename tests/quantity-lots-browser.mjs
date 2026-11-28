import { pathToFileURL, fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const { chromium } = await import(process.env.ADRAFTEO_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ADRAFTEO_PLAYWRIGHT_MODULE).href : 'playwright')
const fixtureId = '\0virtual:quantity-preview.jsx'
const fixture = `import React,{useRef} from 'react';import {createRoot} from 'react-dom/client';import {FullLotEditor,SplitQuantityForm} from '/src/components/InventoryQuantityForms.jsx';import {Modal} from '/src/components/Modal.jsx';import '/src/styles.css';
const lot={id:'lot',name:'Blind bags',status:'in_stock',seller_to_forwarder_cost:10,updated_at:'2026-01-01'};
const items=[{id:'a',name:'Bag A',quantity:3,status:'in_stock',base_purchase_price:60,seller_to_forwarder_cost:5,inbound_cost:15,created_at:'2026-01-01',updated_at:'2026-01-01'},{id:'b',name:'Bag B',quantity:2,status:'kept',base_purchase_price:40,inbound_cost:0,created_at:'2026-01-02',updated_at:'2026-01-01'}];
function Preview(){const dirty=useRef(false);window.__dirty=()=>dirty.current;const save=async draft=>{window.__saved=draft;if(window.__fail)throw Object.assign(new Error('Save failed'),{code:'P0001'});};return React.createElement('div',{className:'app-shell'},React.createElement(Modal,{wide:true,title:'Test',subtitle:'Quantity forms',onClose:()=>{window.__closed=!dirty.current||confirm('Discard?')}},location.hash==='#split'?React.createElement(SplitQuantityForm,{item:items[0],onSave:save,onCancel:()=>{}}):React.createElement(FullLotEditor,{lot,items,templates:[],dirtyRef:dirty,onSave:save,onCancel:()=>{}})))};createRoot(document.getElementById('root')).render(React.createElement(Preview));`
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), appType: 'custom', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'quantity-fixture', resolveId(id) { if(id==='virtual:quantity-preview.jsx') return fixtureId }, load(id) { if(id===fixtureId) return fixture } }] })
server.middlewares.use('/__quantity-preview', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/html')
    res.end(await server.transformIndexHtml('/__quantity-preview', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:quantity-preview.jsx"></script></body></html>'))
  } catch(error) { next(error) }
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('dialog', dialog => dialog.accept())
  page.on('pageerror', error => errors.push(error.message))
  const url = `http://127.0.0.1:${server.httpServer.address().port}/__quantity-preview`
  await page.goto(url)
  await page.getByLabel('Lot name', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.__dirty()), false)
  await page.getByRole('button', { name: '+ Add sub-item', exact: true }).click()
  await page.getByLabel('Item name', { exact: true }).nth(2).fill('New bag')
  await page.getByLabel('Quantity', { exact: true }).nth(2).fill('2')
  assert.match(await page.locator('section.form').nth(2).innerText(), /Shipment fees €4.29/)
  await page.waitForFunction(() => window.__dirty())
  await page.evaluate(() => { window.__fail = true })
  await page.getByRole('button', { name: 'Save lot and recalculate', exact: true }).click()
  await page.getByRole('alert').getByText('Save failed').waitFor()
  assert.equal(await page.getByLabel('Item name', { exact: true }).nth(2).inputValue(), 'New bag')
  await page.evaluate(() => { window.__fail = false })
  await page.getByRole('button', { name: 'Save lot and recalculate', exact: true }).click()
  const saved = await page.evaluate(() => window.__saved)
  assert.equal(saved.items.length, 3)
  assert.equal(saved.goods_total, 100)
  assert.equal(Number(saved.items[2].quantity), 2)
  assert.equal(saved.items[0].inbound_cost, 15)
  await page.getByRole('button', { name: 'Remove sub-item', exact: true }).first().click()
  await page.getByRole('status').getByText('1 sub-item(s) will be deleted on save.', { exact: false }).waitFor()
  assert.match(await page.locator('section.form').first().innerText(), /Shipment fees €7.50/)
  await page.getByRole('button', { name: 'Save lot and recalculate', exact: true }).click()
  assert.equal((await page.evaluate(() => window.__saved)).removed_items[0].id,'a')
  await page.getByRole('button', { name: 'Undo removals', exact: true }).click()
  assert.equal(await page.getByLabel('Item name', { exact: true }).count(),3)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.goto(url + '?split=1#split')
  await page.getByLabel('Units to separate').fill('2')
  await page.getByLabel('Status of separated units').selectOption('sold')
  await page.getByRole('button', { name: 'Split quantity', exact: true }).click()
  const split = await page.evaluate(() => window.__saved)
  assert.equal(split.split_quantity, 2)
  assert.equal(split.split_status, 'sold')
  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('PASS: full lot editing/addition, failed-save retention, dirty detection, mobile layout and split payload')
} finally {
  if(browser) await browser.close()
  await server.close()
}
