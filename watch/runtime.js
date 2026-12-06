// Wires the real dependencies (Supabase service client, eBay, notifiers) for the
// Vercel functions and local scripts. Tests build these pieces with fakes instead.
import { createEbayClient } from './ebay.js'
import { createNotifiers } from './notifiers/index.js'
import { createServiceClient, createWatchRepository } from './repository.js'

export function createWatchRuntime(config, { log = console } = {}) {
  const repo = createWatchRepository(createServiceClient(config))
  const ebay = createEbayClient({
    clientId: config.ebay.clientId,
    clientSecret: config.ebay.clientSecret,
    marketplaceId: config.ebay.marketplaceId,
    tokenStore: repo.tokenStore,
  })
  const notifiers = createNotifiers(config, repo, { log })
  return { config, repo, ebay, notifiers, log }
}
