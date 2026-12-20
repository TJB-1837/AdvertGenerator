// Build-time view of the public site in every language: routes, metadata, structured data,
// sitemap and llms.txt. Browser code loads one language at a time from src/content instead.
import en from '../content/en.js'
import fr from '../content/fr.js'
import es from '../content/es.js'
import de from '../content/de.js'
import it from '../content/it.js'
import { defaultLocale, localeInfo, localizePath, locales } from './locales.js'
import { articleMeta, author, contactEmail, featurePaths, guidePaths, legalPaths, localizedPaths, logoUrl, pageUpdated, siteName, siteUrl, translatedOn } from './site.js'

export { author, contactEmail, featurePaths, guidePaths, logoUrl, siteName, siteUrl }
export const contents = { en, fr, es, de, it }

const legalMeta = {
  '/legal': { title: 'Legal Notice | Adrafteo', description: 'Website editor and hosting information for Adrafteo.' },
  '/privacy': { title: 'Privacy Policy | Adrafteo', description: 'How Adrafteo handles account, template, inventory and feedback data.' },
  '/terms': { title: 'Terms of Use | Adrafteo', description: 'Terms for using the Adrafteo reseller workspace.' },
}

const latest = (a, b) => (a > b ? a : b)
const englishUpdated = path => articleMeta[path]?.updated ?? pageUpdated[path]

export function alternatesFor(path) {
  if (!localizedPaths.includes(path)) return []
  return [
    ...locales.map(locale => ({ hreflang: locale, href: `${siteUrl}${localizePath(path, locale)}` })),
    { hreflang: 'x-default', href: `${siteUrl}${localizePath(path, defaultLocale)}` },
  ]
}

// Every public address ('/', '/fr', '/fr/faq'…) with its language, unprefixed path and metadata.
export const publicRoutes = {}
for (const locale of locales) {
  const content = contents[locale]
  for (const path of localizedPaths) {
    const article = content.articles[path]
    const meta = article ? { title: `${article.title} | Adrafteo`, description: article.description } : content.routes[path]
    const updated = locale === defaultLocale ? englishUpdated(path) : latest(englishUpdated(path), translatedOn)
    publicRoutes[localizePath(path, locale)] = { ...meta, updated, locale, path, alternates: alternatesFor(path) }
  }
}
for (const path of legalPaths) publicRoutes[path] = { ...legalMeta[path], noindex: true, locale: defaultLocale, path }

// Legacy English views used by tests and tools.
export const productSummary = en.productSummary
export const faqItems = en.faqItems
export const pricingFaq = en.pricingFaq
export const articles = Object.fromEntries(Object.entries(en.articles).map(([path, article]) => [path, { ...article, ...articleMeta[path] }]))

export function getPage(fullPath) {
  const route = publicRoutes[fullPath]
  if (!route) return null
  const content = contents[route.locale]
  const meta = articleMeta[route.path]
  const article = content.articles[route.path] && {
    ...content.articles[route.path],
    ...meta,
    published: route.locale === defaultLocale ? meta.published : translatedOn,
    updated: route.updated,
  }
  return { ...route, content, article }
}

export function breadcrumbs(fullPath) {
  const page = getPage(fullPath)
  if (!page || page.path === '/') return []
  const { ui, articles: texts, guidesHub } = page.content
  const trail = [[ui.breadcrumbHome, localizePath('/', page.locale)]]
  if (articleMeta[page.path]?.kind === 'guide') trail.push([ui.breadcrumbGuides, localizePath('/guides', page.locale)])
  const title = texts[page.path]?.title ?? (page.path === '/guides' ? guidesHub.title : page.title.replace(/ \| Adrafteo$/, ''))
  trail.push([title, fullPath])
  return trail
}

const ref = id => ({ '@id': `${siteUrl}/#${id}` })

export function structuredData(fullPath) {
  const page = getPage(fullPath)
  if (!page || page.noindex) return []
  const { path, locale, content, article } = page
  const url = `${siteUrl}${fullPath}`
  const trail = breadcrumbs(fullPath)
  const webPage = {
    '@context': 'https://schema.org',
    '@type': path === '/faq' ? 'FAQPage' : path === '/about' ? 'AboutPage' : path === '/guides' ? 'CollectionPage' : 'WebPage',
    '@id': `${url}#page`,
    url,
    name: page.title,
    description: page.description,
    inLanguage: locale,
    isPartOf: ref('website'),
    publisher: ref('organization'),
    primaryImageOfPage: { '@type': 'ImageObject', url: `${siteUrl}/og-image.png`, width: 1200, height: 630 },
    ...(page.updated ? { dateModified: page.updated } : {}),
    ...(trail.length ? { breadcrumb: { '@id': `${url}#breadcrumb` } } : {}),
  }
  const result = []
  if (path === '/' && locale === defaultLocale) {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${siteUrl}/#organization`,
      name: siteName,
      url: `${siteUrl}/`,
      logo: { '@type': 'ImageObject', url: logoUrl, width: 512, height: 512 },
      image: `${siteUrl}/og-image.png`,
      description: en.productSummary,
      email: contactEmail,
      founder: { '@type': 'Person', name: author.name, url: author.url },
      areaServed: 'Worldwide',
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: contactEmail, availableLanguage: ['English', 'French'] },
    }, {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      name: siteName,
      alternateName: 'Adrafteo reseller workspace',
      url: `${siteUrl}/`,
      description: page.description,
      inLanguage: locales,
      publisher: ref('organization'),
    })
  }
  if (path === '/') {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      '@id': `${url}#application`,
      name: siteName,
      url,
      description: content.productSummary,
      inLanguage: locale,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Reseller inventory and listing management',
      operatingSystem: 'Web browser',
      browserRequirements: 'Requires JavaScript and a modern web browser.',
      isAccessibleForFree: true,
      image: `${siteUrl}/og-image.png`,
      publisher: ref('organization'),
      creator: { '@type': 'Person', name: author.name, url: author.url },
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR', description: content.pricing.planNote },
      audience: { '@type': 'BusinessAudience', audienceType: content.ui.eyebrow.feature },
      featureList: content.pricing.features,
    })
  }
  result.push(webPage)
  if (trail.length) {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: trail.map(([name, itemPath], index) => ({ '@type': 'ListItem', position: index + 1, name, item: `${siteUrl}${itemPath}` })),
    })
  }
  const faq = path === '/' || path === '/faq' ? content.faqItems : path === '/pricing' ? content.pricingFaq : article?.faq
  if (faq) {
    const entities = faq.map(({ question, answer }) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } }))
    if (path === '/faq') webPage.mainEntity = entities
    else result.push({ '@context': 'https://schema.org', '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: locale, mainEntity: entities })
  }
  if (article?.kind === 'guide') {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'Article',
      '@id': `${url}#article`,
      headline: article.title,
      description: article.description,
      image: `${siteUrl}/og-image.png`,
      datePublished: article.published,
      dateModified: article.updated,
      mainEntityOfPage: { '@id': `${url}#page` },
      author: { '@type': 'Person', name: author.name, url: author.url },
      publisher: ref('organization'),
      inLanguage: locale,
    })
  }
  if (path === '/guides') {
    webPage.mainEntity = { '@type': 'ItemList', itemListElement: guidePaths.map((guide, index) => ({ '@type': 'ListItem', position: index + 1, url: `${siteUrl}${localizePath(guide, locale)}`, name: content.articles[guide].title })) }
  }
  if (path === '/about') {
    webPage.mainEntity = { '@type': 'Person', name: author.name, url: author.url, jobTitle: 'Founder and developer of Adrafteo', worksFor: ref('organization'), workLocation: { '@type': 'Place', name: 'France' } }
  }
  return result
}

export function renderSitemap() {
  const urls = Object.entries(publicRoutes).filter(([, page]) => !page.noindex).map(([fullPath, page]) => {
    const links = page.alternates.map(({ hreflang, href }) => `\n    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`).join('')
    return `  <url><loc>${siteUrl}${fullPath}</loc><lastmod>${page.updated}</lastmod>${links}\n  </url>`
  }).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`
}

// llms.txt: a plain-text map of the public site for AI assistants, generated from the same content.
export function renderLlmsTxt() {
  const title = path => en.articles[path]?.title || publicRoutes[path].title.replace(/ \| Adrafteo$/, '')
  const line = path => `- [${title(path)}](${siteUrl}${path}): ${publicRoutes[path].description}`
  const languages = locales.filter(locale => locale !== defaultLocale).map(locale => {
    const home = localizePath('/', locale)
    return `- [${localeInfo[locale].name}](${siteUrl}${home}): ${contents[locale].routes['/'].description}`
  })
  return `# Adrafteo

> ${en.productSummary}

Adrafteo is free during the beta. The public site is available in English, French, Spanish, German and Italian; the workspace is in English. It is built by ${author.name} (independent developer, France), and available at ${siteUrl}/app.

## Product
${['/', '/pricing', '/faq', '/about'].map(line).join('\n')}

## Features
${featurePaths.map(line).join('\n')}

## Guides
${['/guides', ...guidePaths].map(line).join('\n')}

## Other languages
Every page above also exists under /fr, /es, /de and /it (for example ${siteUrl}/fr/ebay-watch).
${languages.join('\n')}

## Frequently asked questions
${en.faqItems.map(({ question, answer }) => `- ${question} ${answer}`).join('\n')}

## Limits
Advert generation replaces variables locally in the browser; it does not use AI. Users review and paste the text themselves. Adrafteo does not automatically publish or synchronise marketplace listings and is not affiliated with Vinted, eBay, Depop or Anthropic. eBay Watch covers eBay.com only. Saved account data is private and is not a public content source.

## Contact
${contactEmail}
`
}

const blockToText = block => typeof block === 'string' ? block
  : block.list ? block.list.map(item => `- ${item}`).join('\n')
    : block.steps ? block.steps.map((item, index) => `${index + 1}. ${item}`).join('\n')
      : block.code ? '```\n' + block.code + '\n```'
        : block.table ? [block.table.head, ...block.table.rows].map(row => `| ${row.join(' | ')} |`).join('\n').replace(/\n/, `\n|${block.table.head.map(() => ' --- |').join('')}\n`)
          : ''

// llms-full.txt: the full English text of every public article, for assistants that prefer one document.
export function renderLlmsFullTxt() {
  const pages = Object.entries(articles).map(([path, article]) => {
    const body = article.sections.map(([heading, content]) => `### ${heading}\n\n${(Array.isArray(content) ? content : [content]).map(blockToText).join('\n\n')}`).join('\n\n')
    const faq = article.faq ? `\n\n### Questions\n\n${article.faq.map(({ question, answer }) => `**${question}** ${answer}`).join('\n\n')}` : ''
    return `## ${article.title}\n\nURL: ${siteUrl}${path}\nUpdated: ${article.updated}\n\n${article.intro}\n\n${body}${faq}`
  })
  return `# Adrafteo — full public content\n\n> ${en.productSummary}\n\n${pages.join('\n\n---\n\n')}\n\n---\n\n## Frequently asked questions\n\n${en.faqItems.map(({ question, answer }) => `**${question}** ${answer}`).join('\n\n')}\n`
}
