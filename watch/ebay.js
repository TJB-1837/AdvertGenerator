// eBay Browse API client: OAuth "client credentials" token with caching, and the
// newest listings for a saved search. Official API only, no scraping.
export const tokenUrl = 'https://api.ebay.com/identity/v1/oauth2/token'
export const searchUrl = 'https://api.ebay.com/buy/browse/v1/item_summary/search'
export const tokenScope = 'https://api.ebay.com/oauth/api_scope'

const marketplaceCurrencies = { EBAY_US: 'USD', EBAY_FR: 'EUR', EBAY_GB: 'GBP', EBAY_DE: 'EUR', EBAY_CA: 'CAD' }
const pageSize = 50
// Renew a little before expiry so a token never dies in the middle of a run.
const tokenMarginMs = 120_000
const defaultRetryAfterSeconds = 900

export class EbayApiError extends Error {
  constructor(message, { status = 0, cause } = {}) {
    super(message, cause ? { cause } : undefined)
    this.name = 'EbayApiError'
    this.status = status
  }
}

export class EbayRateLimitError extends EbayApiError {
  constructor(retryAfterSeconds) {
    super(`eBay rate limit reached; retry in ${retryAfterSeconds} s`, { status: 429 })
    this.name = 'EbayRateLimitError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export function currencyForMarketplace(marketplaceId) {
  return marketplaceCurrencies[marketplaceId] ?? 'USD'
}

const money = (value) => Number(value).toFixed(2)

// Filter syntax: https://developer.ebay.com/api-docs/buy/static/ref-buy-browse-filters.html
export function buildSearchFilter(search, delivery = {}, currency = 'USD') {
  const filters = []
  const min = search.min_price ?? null
  const max = search.max_price ?? null
  if (min !== null || max !== null) {
    filters.push(`price:[${min !== null ? money(min) : ''}..${max !== null ? money(max) : ''}]`, `priceCurrency:${currency}`)
  }
  if (search.condition === 'new') filters.push('conditions:{NEW}')
  if (search.condition === 'used') filters.push('conditions:{USED}')
  // Without this filter eBay may leave auctions out: always say what we want.
  const buying = { fixed_price: 'FIXED_PRICE', auction: 'AUCTION' }[search.buying_option] ?? 'FIXED_PRICE|AUCTION'
  filters.push(`buyingOptions:{${buying}}`)
  if (delivery?.country) filters.push(`deliveryCountry:${delivery.country}`)
  return filters.join(',')
}

// Lets eBay estimate shipping to the seller's delivery location (country + postal code).
export function buildEndUserContext(delivery = {}) {
  if (!delivery?.country) return null
  const location = [`country=${delivery.country}`]
  if (delivery.postal_code) location.push(`zip=${delivery.postal_code}`)
  return `contextualLocation=${encodeURIComponent(location.join(','))}`
}

export function buildSearchUrl(search, delivery, { currency = 'USD', offset = 0 } = {}) {
  const params = new URLSearchParams({
    q: search.keywords,
    sort: 'newlyListed',
    limit: String(pageSize),
    offset: String(offset),
    filter: buildSearchFilter(search, delivery, currency),
  })
  return `${searchUrl}?${params}`
}

export function parseRetryAfter(header, now = Date.now()) {
  if (!header) return defaultRetryAfterSeconds
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1, Math.ceil(seconds))
  const date = Date.parse(header)
  return Number.isFinite(date) ? Math.max(1, Math.ceil((date - now) / 1000)) : defaultRetryAfterSeconds
}

async function readError(response) {
  try {
    const body = await response.json()
    return body?.errors?.[0]?.longMessage || body?.errors?.[0]?.message || body?.error_description || body?.error || ''
  } catch {
    return ''
  }
}

/**
 * @param {object} options
 * @param {{ load(): Promise<{token: string, expiresAt: number}|null>, save(token: {token: string, expiresAt: number}): Promise<void> }} [options.tokenStore]
 *   Shares the token between serverless instances; memory alone would request a new
 *   token on every cold start.
 */
export function createEbayClient({
  clientId,
  clientSecret,
  marketplaceId = 'EBAY_US',
  fetch: fetchImpl = globalThis.fetch,
  tokenStore = null,
  now = () => Date.now(),
  timeoutMs = 10_000,
}) {
  let cached = null
  const currency = currencyForMarketplace(marketplaceId)
  const isFresh = (token) => token?.token && token.expiresAt - tokenMarginMs > now()

  const request = async (url, init) => {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
    } catch (error) {
      throw new EbayApiError(`eBay request failed: ${error.message}`, { cause: error })
    }
  }

  async function requestToken() {
    const response = await request(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: tokenScope }).toString(),
    })
    if (response.status === 429) throw new EbayRateLimitError(parseRetryAfter(response.headers.get('retry-after'), now()))
    if (!response.ok) {
      throw new EbayApiError(`eBay token request failed (${response.status}) ${await readError(response)}`.trim(), { status: response.status })
    }
    const body = await response.json()
    return { token: body.access_token, expiresAt: now() + Number(body.expires_in || 7200) * 1000 }
  }

  async function getToken({ forceRefresh = false } = {}) {
    if (!forceRefresh && isFresh(cached)) return cached.token
    if (!forceRefresh && tokenStore) {
      const stored = await tokenStore.load().catch(() => null)
      if (isFresh(stored)) {
        cached = stored
        return cached.token
      }
    }
    cached = await requestToken()
    if (tokenStore) await tokenStore.save(cached).catch(() => {})
    return cached.token
  }

  async function searchPage(search, delivery, offset, { retried = false } = {}) {
    const token = await getToken({ forceRefresh: retried })
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'X-EBAY-C-MARKETPLACE-ID': marketplaceId,
    }
    const context = buildEndUserContext(delivery)
    if (context) headers['X-EBAY-C-ENDUSERCTX'] = context
    const response = await request(buildSearchUrl(search, delivery, { currency, offset }), { headers })
    if (response.status === 401 && !retried) return searchPage(search, delivery, offset, { retried: true })
    if (response.status === 429) throw new EbayRateLimitError(parseRetryAfter(response.headers.get('retry-after'), now()))
    if (!response.ok) {
      throw new EbayApiError(`eBay search failed (${response.status}) ${await readError(response)}`.trim(), { status: response.status })
    }
    return response.json()
  }

  /**
   * Newest listings first. Reads further pages only while the oldest listing on the
   * page is still newer than `newerThan` (more new listings may follow), at most maxPages.
   * `onApiCall` runs before every search request so the caller can enforce its budget.
   */
  async function searchNewest(search, delivery, { maxPages = 1, newerThan = null, onApiCall = async () => {} } = {}) {
    const items = []
    let pages = 0
    for (let offset = 0; pages < maxPages; offset += pageSize) {
      await onApiCall()
      const page = await searchPage(search, delivery, offset)
      pages += 1
      const summaries = page.itemSummaries ?? []
      items.push(...summaries)
      const oldest = summaries.at(-1)?.itemCreationDate
      const mayHaveMore = Boolean(page.next) && summaries.length === pageSize && newerThan && oldest && new Date(oldest) > new Date(newerThan)
      if (!mayHaveMore) break
    }
    return { items, pages, currency }
  }

  return { getToken, searchNewest, currency, marketplaceId }
}
