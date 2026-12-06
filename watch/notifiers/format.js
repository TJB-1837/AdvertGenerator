// Wording shared by every notification channel.
import { formatListingMoney, isAuction, timeLeft } from '../../src/lib/watch.js'

export function priceLine(listing, now = Date.now()) {
  const price = formatListingMoney(listing.price, listing.currency) || 'Price not provided'
  if (isAuction(listing)) {
    const left = timeLeft(listing.auction_end_at, now)
    return `Auction · ${price}${left ? ` · ${left}` : ''}`
  }
  const shipping =
    listing.shipping_cost === null || listing.shipping_cost === undefined
      ? ''
      : Number(listing.shipping_cost) === 0
        ? ' · free shipping'
        : ` + ${formatListingMoney(listing.shipping_cost, listing.currency)} shipping`
  return `${price}${shipping}`
}

export const watchPageUrl = (appUrl) => `${appUrl}/app?view=watch`

export function overflowText(count, searchName) {
  return `${count} more new listing${count === 1 ? '' : 's'} for “${searchName}”. Open Adrafteo to see them all.`
}

export const testMessage = {
  title: 'Adrafteo test notification',
  body: 'Notifications work. You will be alerted here when a saved eBay search finds a new listing.',
}
