import { pathToFileURL, fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const { chromium } = await import(
  process.env.ADRAFTEO_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ADRAFTEO_PLAYWRIGHT_MODULE).href : 'playwright'
)

const fixtureId = '\0virtual:modal-preview.jsx'
const fixture = `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Modal} from '/src/components/Modal.jsx';import '/src/styles/workspace.css';
const h=React.createElement;
function Preview(){const [outer,setOuter]=useState(false);const [inner,setInner]=useState(false);window.__closed=window.__closed||[];
return h('div',{className:'ws'},h('button',{id:'open',onClick:()=>setOuter(true)},'Open'),
outer?h(Modal,{title:'Outer',subtitle:'First',onClose:()=>{window.__closed.push('outer');setOuter(false)}},h('input',{'aria-label':'Outer field',defaultValue:'Some text to select'}),h('button',{type:'button',onClick:()=>setInner(true)},'Open inner')):null,
inner?h(Modal,{title:'Inner',subtitle:'Second',onClose:()=>{window.__closed.push('inner');setInner(false)}},h('input',{'aria-label':'Inner field'}),h('button',{type:'button'},'Last')):null)}
createRoot(document.getElementById('root')).render(h(Preview));`

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{ name: 'modal-fixture', resolveId(id) { if (id === 'virtual:modal-preview.jsx') return fixtureId }, load(id) { if (id === fixtureId) return fixture } }],
})
server.middlewares.use('/__modal-preview', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/html')
    res.end(await server.transformIndexHtml('/__modal-preview', '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:modal-preview.jsx"></script></body></html>'))
  } catch (error) { next(error) }
})

let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__modal-preview`)
  const closed = () => page.evaluate(() => window.__closed)

  await page.click('#open')
  const outerField = page.getByLabel('Outer field')
  await outerField.waitFor()
  assert.equal(await outerField.evaluate((el) => el === document.activeElement), true, 'first field receives focus')
  assert.equal(await page.getByRole('dialog', { name: 'Outer' }).count(), 1, 'dialog is labelled by its title')

  // A selection dragged from the field onto the backdrop must not close the dialog.
  const box = await outerField.boundingBox()
  await page.mouse.move(box.x + 5, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(5, 5, { steps: 5 })
  await page.mouse.up()
  assert.deepEqual(await closed(), [], 'drag-selection does not close')

  // Escape closes only the top dialog, then focus returns to what opened it.
  await page.getByRole('button', { name: 'Open inner' }).click()
  await page.getByLabel('Inner field').waitFor()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.equal(
    await page.evaluate(() => document.querySelectorAll('[role="dialog"]')[1].contains(document.activeElement)),
    true,
    'Tab stays inside the top dialog',
  )
  await page.keyboard.press('Escape')
  assert.deepEqual(await closed(), ['inner'])
  assert.equal(
    await page.getByRole('button', { name: 'Open inner' }).evaluate((el) => el === document.activeElement),
    true,
    'focus returns to the opener',
  )
  await page.keyboard.press('Escape')
  assert.deepEqual(await closed(), ['inner', 'outer'])

  // A plain click on the backdrop still closes.
  await page.click('#open')
  await outerField.waitFor()
  await page.mouse.click(5, 5)
  assert.deepEqual(await closed(), ['inner', 'outer', 'outer'])
  assert.deepEqual(errors, [])
  console.log('PASS: modal focus, focus trap, Escape on top dialog only, drag-selection safety and backdrop click')
} finally {
  await browser?.close()
  await server.close()
}
