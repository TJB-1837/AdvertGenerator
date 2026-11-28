import { pathToFileURL, fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const { chromium } = await import(
  process.env.ADRAFTEO_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.ADRAFTEO_PLAYWRIGHT_MODULE).href : 'playwright'
)

const mockId = '\0virtual:consent-supabase'
const mock = `
window.__calls = []
const params = new URLSearchParams(location.search)
const signedIn = params.get('signed') !== 'no'
const session = signedIn ? { user: { id: 'user-1', email: 'seller@example.com' } } : null
export const supabase = {
  auth: {
    async getSession() { return { data: { session } } },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } } },
    async signOut() { window.__calls.push(['signOut']) },
    async signInWithOAuth(options) { window.__calls.push(['google', options]); return { data: {}, error: null } },
    oauth: {
      async getAuthorizationDetails(id) {
        window.__calls.push(['details', id])
        if (params.get('mode') === 'consented') return { data: { redirect_url: '/__done?code=already' }, error: null }
        return { data: { authorization_id: id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', client: { id: 'c1', name: 'Claude' }, user: { id: 'user-1', email: 'seller@example.com' }, scope: 'openid email' }, error: null }
      },
      async approveAuthorization(id, options) { window.__calls.push(['approve', id, options]); return { data: { redirect_url: '/__done?code=granted' }, error: null } },
      async denyAuthorization(id, options) { window.__calls.push(['deny', id, options]); return { data: { redirect_url: '/__done?error=access_denied' }, error: null } },
    },
  },
}`
const fixtureId = '\0virtual:consent-preview.jsx'
const fixture = `import React from 'react';import {createRoot} from 'react-dom/client';import {OAuthConsentPage} from '/src/pages/OAuthConsentPage.jsx';import '/src/styles.css';
createRoot(document.getElementById('root')).render(React.createElement(OAuthConsentPage));`

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'consent-fixture',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'virtual:consent-preview.jsx') return fixtureId
      if (id.endsWith('/lib/supabase') || id.endsWith('/lib/supabase.js')) return mockId
    },
    load(id) {
      if (id === mockId) return mock
      if (id === fixtureId) return fixture
    },
  }],
})
server.middlewares.use('/__done', (req, res) => res.end('done'))
server.middlewares.use('/__consent', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/html')
    res.end(await server.transformIndexHtml('/__consent', '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/@id/__x00__virtual:consent-preview.jsx"></script></body></html>'))
  } catch (error) { next(error) }
})

let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const base = `http://127.0.0.1:${server.httpServer.address().port}`

  await page.goto(`${base}/__consent?authorization_id=auth-1`)
  await page.getByRole('heading', { name: 'Allow Claude to access your workspace?' }).waitFor()
  assert.ok(await page.getByText('claude.ai', { exact: true }).isVisible(), 'shows where the seller will be sent back')
  assert.ok(await page.getByText('Change purchase or shipment costs').isVisible())
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(overflow, false, 'no horizontal overflow on mobile')
  await page.getByRole('button', { name: 'Allow access' }).click()
  await page.waitForURL(/__done\?code=granted/)
  console.log('PASS: consent shows the client, destination and permissions; approval returns to Claude')

  await page.goto(`${base}/__consent?authorization_id=auth-2`)
  await page.getByRole('button', { name: 'Deny' }).click()
  await page.waitForURL(/__done\?error=access_denied/)
  console.log('PASS: denial returns an access_denied error to the client')

  await page.goto(`${base}/__consent?authorization_id=auth-3&mode=consented`)
  await page.waitForURL(/__done\?code=already/)
  console.log('PASS: an already approved client is sent back without asking again')

  await page.goto(`${base}/__consent?authorization_id=auth-4&signed=no`)
  await page.getByRole('heading', { name: 'Sign in to connect.' }).waitFor()
  await page.getByRole('button', { name: /Google/ }).click()
  const google = await page.evaluate(() => window.__calls.find((call) => call[0] === 'google'))
  assert.equal(google[1].options.redirectTo, `${base}/__consent?authorization_id=auth-4&signed=no`, 'Google sign-in returns to the consent page')
  console.log('PASS: signed-out sellers sign in first and come back to the same request')

  await page.goto(`${base}/__consent`)
  await page.getByRole('heading', { name: 'Connection not available' }).waitFor()
  console.log('PASS: incomplete links explain what to do')

  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
