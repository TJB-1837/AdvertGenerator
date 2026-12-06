import test from 'node:test'
import assert from 'node:assert/strict'
import { buildEndUserContext, buildSearchFilter, buildSearchUrl, createEbayClient, EbayApiError, EbayRateLimitError, parseRetryAfter } from '../watch/ebay.js'

const search = { keywords: 'Halo Mega', min_price: 10, max_price: 150.5, condition: 'used', buying_option: 'any' }

// Scripted fetch: answers come from a queue and every request is recorded.
function fakeFetch(answers) {
  const calls = []
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const answer = answers.shift()
    if (!answer) throw new Error(`unexpected request ${url}`)
    if (answer instanceof Error) throw answer
    const { status = 200, body = {}, headers = {} } = answer
    return new Response(JSON.stringify(body), { status, headers })
  }
  return { fetch, calls }
}

const token = (value = 'token-1', expires = 7200) => ({ body: { access_token: value, expires_in: expires, token_type: 'Application Access Token' } })
const page = (count, { next = false, from = 0, date = (index) => `2026-12-06T10:${String(59 - index).padStart(2, '0')}:00Z` } = {}) => ({
  body: {
    itemSummaries: Array.from({ length: count }, (_, index) => ({ itemId: `v1|${from + index}|0`, itemCreationDate: date(from + index) })),
    ...(next ? { next: 'https://api.ebay.com/next' } : {}),
  },
})

test('filters encode price, condition, buying options and delivery country', () => {
  assert.equal(buildSearchFilter(search, { country: 'US' }, 'USD'), 'price:[10.00..150.50],priceCurrency:USD,conditions:{USED},buyingOptions:{FIXED_PRICE|AUCTION},deliveryCountry:US')
  assert.equal(buildSearchFilter({ min_price: null, max_price: 50, condition: 'any', buying_option: 'auction' }), 'price:[..50.00],priceCurrency:USD,buyingOptions:{AUCTION}')
  assert.equal(buildSearchFilter({ condition: 'new', buying_option: 'fixed_price' }), 'conditions:{NEW},buyingOptions:{FIXED_PRICE}')
  const url = new URL(buildSearchUrl(search, {}, { offset: 50 }))
  assert.equal(url.searchParams.get('q'), 'Halo Mega')
  assert.equal(url.searchParams.get('sort'), 'newlyListed')
  assert.equal(url.searchParams.get('limit'), '50')
  assert.equal(url.searchParams.get('offset'), '50')
})

test('the delivery location becomes the end-user context header', () => {
  assert.equal(buildEndUserContext({ country: 'US', postal_code: '19720' }), 'contextualLocation=country%3DUS%2Czip%3D19720')
  assert.equal(buildEndUserContext({ country: 'FR' }), 'contextualLocation=country%3DFR')
  assert.equal(buildEndUserContext({}), null)
})

test('the token is requested once with Basic auth, then reused until it expires', async () => {
  let clock = 0
  const { fetch, calls } = fakeFetch([token('a'), page(1), page(1), token('b'), page(1)])
  const client = createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => clock })
  await client.searchNewest(search, { country: 'US', postal_code: '19720' })
  await client.searchNewest(search, {})
  clock = 7200 * 1000
  await client.searchNewest(search, {})

  const tokenCalls = calls.filter((call) => call.url.includes('/oauth2/token'))
  assert.equal(tokenCalls.length, 2)
  assert.equal(tokenCalls[0].init.headers.Authorization, `Basic ${Buffer.from('id:secret').toString('base64')}`)
  assert.match(tokenCalls[0].init.body, /grant_type=client_credentials/)
  assert.match(tokenCalls[0].init.body, /scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope/)
  const firstSearch = calls[1].init.headers
  assert.equal(firstSearch.Authorization, 'Bearer a')
  assert.equal(firstSearch['X-EBAY-C-MARKETPLACE-ID'], 'EBAY_US')
  assert.equal(firstSearch['X-EBAY-C-ENDUSERCTX'], 'contextualLocation=country%3DUS%2Czip%3D19720')
  assert.equal(calls[2].init.headers['X-EBAY-C-ENDUSERCTX'], undefined)
  assert.equal(calls[4].init.headers.Authorization, 'Bearer b')
})

test('a stored token is reused across instances and a fresh one is saved', async () => {
  const saved = []
  const store = { load: async () => ({ token: 'stored', expiresAt: 10_000_000 }), save: async (value) => saved.push(value) }
  const { fetch, calls } = fakeFetch([page(1)])
  await createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => 0, tokenStore: store }).searchNewest(search, {})
  assert.equal(calls[0].init.headers.Authorization, 'Bearer stored')

  const empty = { load: async () => null, save: async (value) => saved.push(value) }
  const second = fakeFetch([token('new'), page(1)])
  await createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch: second.fetch, now: () => 0, tokenStore: empty }).searchNewest(search, {})
  assert.deepEqual(saved, [{ token: 'new', expiresAt: 7200 * 1000 }])
})

test('a 401 renews the token once and retries', async () => {
  const { fetch, calls } = fakeFetch([token('old'), { status: 401, body: { errors: [{ message: 'Invalid access token' }] } }, token('fresh'), page(2)])
  const result = await createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => 0 }).searchNewest(search, {})
  assert.equal(result.items.length, 2)
  assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer fresh')
})

test('429 raises a rate-limit error carrying Retry-After', async () => {
  const { fetch } = fakeFetch([token(), { status: 429, headers: { 'Retry-After': '120' }, body: {} }])
  await assert.rejects(
    createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => 0 }).searchNewest(search, {}),
    (error) => error instanceof EbayRateLimitError && error.retryAfterSeconds === 120,
  )
  assert.equal(parseRetryAfter(null), 900)
  assert.equal(parseRetryAfter('Sun, 06 Dec 2026 10:01:00 GMT', Date.parse('2026-12-06T10:00:00Z')), 60)
})

test('other failures raise an eBay error with the API message', async () => {
  const { fetch } = fakeFetch([token(), { status: 500, body: { errors: [{ message: 'Internal error' }] } }])
  await assert.rejects(
    createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => 0 }).searchNewest(search, {}),
    (error) => error instanceof EbayApiError && error.status === 500 && /Internal error/.test(error.message),
  )
  const network = fakeFetch([token(), new TypeError('socket hang up')])
  await assert.rejects(createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch: network.fetch, now: () => 0 }).searchNewest(search, {}), /socket hang up/)
})

test('more pages are read only while results are newer than the last check', async () => {
  const { fetch, calls } = fakeFetch([token(), page(50, { next: true }), page(50, { next: true, from: 50, date: () => '2026-12-06T09:00:00Z' })])
  let counted = 0
  const result = await createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => 0 }).searchNewest(search, {}, {
    maxPages: 3,
    newerThan: '2026-12-06T09:30:00Z',
    onApiCall: async () => {
      counted += 1
    },
  })
  assert.equal(result.pages, 2, 'the second page reaches listings older than the last check')
  assert.equal(result.items.length, 100)
  assert.equal(counted, 2, 'every search request goes through the budget hook')
  assert.equal(new URL(calls[2].url).searchParams.get('offset'), '50')

  const single = fakeFetch([token(), page(50, { next: true })])
  const first = await createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch: single.fetch, now: () => 0 }).searchNewest(search, {}, { maxPages: 1 })
  assert.equal(first.pages, 1)
})

test('the budget hook can stop a search before eBay is called', async () => {
  const { fetch, calls } = fakeFetch([])
  await assert.rejects(
    createEbayClient({ clientId: 'id', clientSecret: 'secret', fetch, now: () => 0 }).searchNewest(search, {}, { onApiCall: async () => { throw new Error('budget') } }),
    /budget/,
  )
  assert.equal(calls.length, 0)
})
