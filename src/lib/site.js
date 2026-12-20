// Facts shared by every language of the public site. Translated text lives in src/content/<locale>.js.
export const siteUrl = 'https://adrafteo.com'
export const siteName = 'Adrafteo'
export const author = { name: 'Antoine Marmol', url: `${siteUrl}/about` }
export const contactEmail = 'adrafteo@gmail.com'
export const logoUrl = `${siteUrl}/icon-512.png`

// Translations were first published on this date.
export const translatedOn = '2026-12-20'

// Page kind and English publication dates, by unprefixed path.
export const articleMeta = {
  '/listing-templates': { kind: 'feature', published: '2026-10-26', updated: '2026-12-19' },
  '/reseller-inventory': { kind: 'feature', published: '2026-10-26', updated: '2026-12-19' },
  '/reseller-profit-tracking': { kind: 'feature', published: '2026-10-26', updated: '2026-10-26' },
  '/import-shipment-costs': { kind: 'feature', published: '2026-12-19', updated: '2026-12-19' },
  '/ebay-watch': { kind: 'feature', published: '2026-12-19', updated: '2026-12-19' },
  '/claude-connector': { kind: 'feature', published: '2026-12-19', updated: '2026-12-19' },
  '/guides/reusable-listing-template': { kind: 'guide', published: '2026-10-26', updated: '2026-10-26' },
  '/guides/listing-template-examples': { kind: 'guide', published: '2026-12-19', updated: '2026-12-19' },
  '/guides/resale-cost-and-profit': { kind: 'guide', published: '2026-10-26', updated: '2026-10-26' },
  '/guides/allocate-import-shipping-costs': { kind: 'guide', published: '2026-12-19', updated: '2026-12-19' },
  '/about': { kind: 'about', published: '2026-12-19', updated: '2026-12-19' },
}

export const pageUpdated = { '/': '2026-12-19', '/pricing': '2026-12-20', '/faq': '2026-12-20', '/guides': '2026-12-19' }

export const guidePaths = Object.keys(articleMeta).filter(path => articleMeta[path].kind === 'guide')
export const featurePaths = Object.keys(articleMeta).filter(path => articleMeta[path].kind === 'feature')

// Pages translated into every language. Legal pages stay in English only.
export const localizedPaths = ['/', '/pricing', '/faq', '/guides', ...Object.keys(articleMeta)]
export const legalPaths = ['/legal', '/privacy', '/terms']
