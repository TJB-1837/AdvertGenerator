// eBay Watch rules shared by the Watch page and the background job (watch/).
// Pure functions only: no browser or Node API, so both sides import this file.

export const watchIntervals = [3, 5, 10, 15, 30, 60]

export const watchConditions = {
  any: 'Any condition',
  new: 'New',
  used: 'Used',
}

export const watchBuyingOptions = {
  any: 'Buy It Now and auctions',
  fixed_price: 'Buy It Now',
  auction: 'Auctions',
}

// Countries offered for the delivery location (eBay.com ships worldwide; these cover
// forwarders in the US and the most common destinations).
export const deliveryCountries = ['US', 'FR', 'GB', 'DE', 'BE', 'NL', 'ES', 'IT', 'CH', 'CA', 'IE', 'PT', 'AT', 'LU']

export const keywordsMaxLength = 100
export const excludedWordsMax = 30

export function emptyWatchSearch() {
  return {
    name: '',
    keywords: '',
    excluded_words: '',
    min_price: '',
    max_price: '',
    condition: 'any',
    buying_option: 'any',
    check_interval_minutes: 3,
    is_active: true,
    notify: true,
    title_must_match: true,
  }
}

// "box, lot\nreplica" -> ['box', 'lot', 'replica']: trimmed, lower-cased, unique.
export function parseExcludedWords(input) {
  const words = (Array.isArray(input) ? input : String(input ?? '').split(/[,\n;]/))
    .map((word) => String(word).trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
  return [...new Set(words)]
}

// Lower case without accents, every run of non-alphanumerics folded to one space.
export function normalizeForMatch(text) {
  return ` ${String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `
}

// Whole words only: excluding "case" keeps "showcase", excluding "for parts" drops
// "Halo Mega Bloks - FOR PARTS".
export function findExcludedWord(title, excludedWords) {
  const haystack = normalizeForMatch(title)
  return (
    parseExcludedWords(excludedWords).find((word) => {
      const needle = normalizeForMatch(word)
      return needle.trim() !== '' && haystack.includes(needle)
    }) ?? null
  )
}

// Every keyword must appear in the title. Letters and digits are compared without
// spaces or punctuation, so "Mega Bloks" also matches "MegaBloks" and "mega-bloks".
export function titleHasAllKeywords(title, keywords) {
  const compactTitle = normalizeForMatch(title).replace(/ /g, '')
  return normalizeForMatch(keywords)
    .trim()
    .split(' ')
    .filter(Boolean)
    .every((word) => compactTitle.includes(word))
}

const parsePrice = (value) => {
  if (value === '' || value === null || value === undefined) return null
  const amount = Number(String(value).replace(',', '.'))
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : Number.NaN
}

// Checks the form and returns the row to save, or the first message to show.
export function validateWatchSearch(form, limits = {}) {
  const name = String(form.name ?? '').trim()
  const keywords = String(form.keywords ?? '').trim().replace(/\s+/g, ' ')
  const excluded = parseExcludedWords(form.excluded_words)
  const minPrice = parsePrice(form.min_price)
  const maxPrice = parsePrice(form.max_price)
  const interval = Number(form.check_interval_minutes)
  const minInterval = limits.min_interval_minutes ?? watchIntervals[0]

  let error = ''
  if (keywords.length < 2) error = 'Enter at least one keyword.'
  else if (keywords.length > keywordsMaxLength) error = `Keywords are limited to ${keywordsMaxLength} characters by eBay.`
  else if (excluded.length > excludedWordsMax) error = `You can exclude up to ${excludedWordsMax} words.`
  else if (Number.isNaN(minPrice) || Number.isNaN(maxPrice) || minPrice < 0 || maxPrice < 0) error = 'Prices must be positive numbers.'
  else if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) error = 'The minimum price is higher than the maximum price.'
  else if (!watchIntervals.includes(interval)) error = 'Choose how often to check this search.'
  else if (interval < minInterval) error = `Your plan checks searches at most every ${minInterval} minutes.`

  if (error) return { error, payload: null }
  return {
    error: '',
    payload: {
      name: (name || keywords).slice(0, 80),
      keywords,
      excluded_words: excluded,
      min_price: minPrice,
      max_price: maxPrice,
      condition: watchConditions[form.condition] ? form.condition : 'any',
      buying_option: watchBuyingOptions[form.buying_option] ? form.buying_option : 'any',
      check_interval_minutes: interval,
      is_active: form.is_active !== false,
      notify: form.notify !== false,
      title_must_match: form.title_must_match !== false,
    },
  }
}

export function toWatchSearchForm(search) {
  if (!search) return emptyWatchSearch()
  return {
    ...emptyWatchSearch(),
    ...search,
    excluded_words: (search.excluded_words ?? []).join(', '),
    min_price: search.min_price ?? '',
    max_price: search.max_price ?? '',
  }
}

export function formatListingMoney(value, currency = 'USD') {
  if (value === null || value === undefined || value === '') return ''
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(Number(value))
  } catch {
    return `${Number(value).toFixed(2)} ${currency}`
  }
}

// "$20 – $150 · Used · Buy It Now"
export function describeWatchFilters(search) {
  const parts = []
  const min = search.min_price
  const max = search.max_price
  if (min !== null && min !== undefined && max !== null && max !== undefined) parts.push(`${formatListingMoney(min)} – ${formatListingMoney(max)}`)
  else if (min !== null && min !== undefined) parts.push(`From ${formatListingMoney(min)}`)
  else if (max !== null && max !== undefined) parts.push(`Up to ${formatListingMoney(max)}`)
  if (search.condition && search.condition !== 'any') parts.push(watchConditions[search.condition])
  if (search.buying_option && search.buying_option !== 'any') parts.push(watchBuyingOptions[search.buying_option])
  return parts.join(' · ')
}

// Interval actually applied when the shared eBay budget forces checks to slow down.
export function effectiveIntervalMinutes(interval, loadFactor = 1) {
  return Math.ceil(Number(interval) * Math.max(1, Number(loadFactor) || 1))
}

export function timeAgo(value, now = Date.now()) {
  if (!value) return ''
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

export function timeLeft(value, now = Date.now()) {
  if (!value) return ''
  const minutes = Math.round((new Date(value).getTime() - now) / 60000)
  if (minutes <= 0) return 'ended'
  if (minutes < 60) return `${minutes} min left`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h ${minutes % 60} min left`
  return `${Math.floor(hours / 24)} days left`
}

export function isAuction(listing) {
  return (listing.buying_options ?? []).includes('AUCTION')
}

// rates: euros for one unit of each currency, e.g. { USD: 0.92 }.
export function convertToEur(amount, currency, rates) {
  if (amount === null || amount === undefined || amount === '') return null
  const value = Number(amount)
  if (!Number.isFinite(value)) return null
  const rate = currency === 'EUR' || !currency ? 1 : Number(rates?.[currency])
  if (!Number.isFinite(rate) || rate <= 0) return null
  return Math.round(value * rate * 100) / 100
}

// Prefills the inventory form from a detected listing. Shipping goes to the
// seller -> forwarder field when the delivery location is a forwarder, otherwise
// it is part of the purchase price.
export function toWatchInventoryDraft(listing, { isForwarder = false, rates, today } = {}) {
  const price = convertToEur(listing.price, listing.currency, rates)
  const shipping = convertToEur(listing.shipping_cost, listing.currency, rates)
  const rate = listing.currency && listing.currency !== 'EUR' ? Number(rates?.[listing.currency]) : null
  const original = [
    formatListingMoney(listing.price, listing.currency),
    listing.shipping_cost === null || listing.shipping_cost === undefined
      ? 'shipping not provided'
      : `${formatListingMoney(listing.shipping_cost, listing.currency)} shipping`,
  ].join(' + ')
  const notes = [
    `eBay listing: ${listing.item_url}`,
    `Listed price: ${original}${rate ? ` (1 ${listing.currency} = ${rate.toFixed(4)} EUR)` : ''}`,
  ].join('\n')

  return {
    name: String(listing.title ?? '').trim().slice(0, 200),
    quantity: 1,
    status: 'in_transit',
    condition: listing.condition || '',
    purchase_date: today,
    base_purchase_price: price === null ? '' : Math.round(((price ?? 0) + (isForwarder ? 0 : shipping ?? 0)) * 100) / 100,
    seller_to_forwarder_cost: isForwarder ? shipping ?? 0 : 0,
    platforms: [],
    notes,
  }
}
