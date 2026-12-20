import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { publicRoutes, siteUrl, articles, getPage, contents } from '../src/lib/public-content.js'
import { locales } from '../src/lib/locales.js'
import { allocateShipmentCosts, getItemProfit, getItemRoi, getShipmentTotal, getShipmentVatAmount } from '../src/lib/workspace.js'

const titles = new Set()
const sitemap = await readFile('dist/sitemap.xml', 'utf8')
// React escapes some characters in rendered text; compare against decoded HTML.
const decode = html => html.replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&')
const otherFooters = Object.fromEntries(locales.map(locale => [locale, locales.filter(other => other !== locale).map(other => contents[other].ui.footer.meta)]))
for (const [path, page] of Object.entries(publicRoutes)) {
  const html = decode(await readFile(`dist${path === '/' ? '' : path}/index.html`, 'utf8'))
  const full = getPage(path)
  assert.ok(html.includes(`<html lang="${page.locale}">`), `${path}: html lang`)
  if (!page.noindex) {
    assert.ok(html.includes(full.content.ui.footer.meta), `${path}: rendered in its own language`)
    for (const other of otherFooters[page.locale]) assert.ok(!html.includes(other), `${path}: no text from another language`)
    assert.equal(page.alternates.length, locales.length + 1, `${path}: one alternate per language plus x-default`)
    for (const { hreflang, href } of page.alternates) {
      assert.ok(html.includes(`<link rel="alternate" hreflang="${hreflang}" href="${href}" />`), `${path}: hreflang ${hreflang}`)
      assert.ok(sitemap.includes(`<xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`), `${path}: sitemap alternate ${hreflang}`)
      assert.ok(publicRoutes[href.slice(siteUrl.length) || '/'], `${path}: alternate ${href} exists`)
    }
  }
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1, `${path}: one rendered H1`)
  assert.ok(html.includes(`<link rel="canonical" href="${siteUrl}${path}"`), `${path}: canonical`)
  assert.ok(!html.includes('<!--page-head-->'), `${path}: metadata inserted`)
  assert.ok(!html.includes('Loading your workspace'), `${path}: public content independent of auth`)
  assert.ok(!titles.has(page.title), `${path}: unique title`)
  titles.add(page.title)
  assert.equal(sitemap.includes(`<loc>${siteUrl}${path}</loc>`), !page.noindex)
  if (!page.noindex) {
    assert.match(page.updated || '', /^\d{4}-\d{2}-\d{2}$/, `${path}: real lastmod date`)
    assert.ok(sitemap.includes(`<loc>${siteUrl}${path}</loc><lastmod>${page.updated}</lastmod>`), `${path}: sitemap lastmod`)
    assert.ok(page.title.length <= 70, `${path}: title length ${page.title.length}`)
    assert.ok(page.description.length >= 70 && page.description.length <= 170, `${path}: description length ${page.description.length}`)
  }
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(match => JSON.parse(match[1]))
  if (!page.noindex) {
    const types = schemas.map(schema => schema['@type'])
    if (path === '/') for (const type of ['Organization', 'WebSite', 'WebApplication']) assert.ok(types.includes(type), `home: ${type} schema`)
    else if (page.path === '/') assert.ok(types.includes('WebApplication'), `${path}: localized application schema`)
    else assert.ok(types.includes('BreadcrumbList'), `${path}: breadcrumb schema`)
    if (full.article?.kind === 'guide') {
      const article = schemas.find(schema => schema['@type'] === 'Article')
      assert.ok(article.datePublished && article.dateModified && article.author.name, `${path}: article dates and author`)
      assert.equal(article.inLanguage, page.locale, `${path}: article language`)
    }
    for (const { question } of full.article?.faq || []) assert.ok(html.includes(question), `${path}: page FAQ visible`)
  }
  if (page.path === '/' || page.path === '/faq') {
    const faq = schemas.find(schema => schema['@type'] === 'FAQPage')
    assert.equal(faq.mainEntity.length, full.content.faqItems.length)
    for (const item of full.content.faqItems) assert.ok(html.includes(item.question), `${path}: schema questions visible`)
  }
  // Crawl all internal links in the generated body, excluding in-page anchors.
  for (const [, href] of html.matchAll(/href="(\/[^"#?]*)"/g)) {
    assert.ok(publicRoutes[href] || href === '/app' || href.startsWith('/assets/') || /^\/[\w-]+\.(png|webmanifest)$/.test(href), `${path}: unknown internal link ${href}`)
  }
}
const app = await readFile('dist/app/index.html', 'utf8')
assert.match(app, /noindex, follow/)
assert.ok(!sitemap.includes('/app'))
assert.match(await readFile('dist/404.html', 'utf8'), /<h1>Page not found<\/h1>/)
const llms = await readFile('dist/llms.txt', 'utf8')
const llmsFull = await readFile('dist/llms-full.txt', 'utf8')
for (const [path, page] of Object.entries(publicRoutes)) {
  if (!page.noindex && page.locale === 'en') assert.ok(llms.includes(`(${siteUrl}${path})`), `llms.txt lists ${path}`)
  if (articles[path]) assert.ok(llmsFull.includes(`URL: ${siteUrl}${path}`), `llms-full.txt contains ${path}`)
}
for (const icon of ['favicon-48.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest']) await access(`dist/${icon}`)
const robots = await readFile('dist/robots.txt', 'utf8')
assert.match(robots, /User-agent: \*\nAllow: \//)
assert.match(robots, /Sitemap: https:\/\/adrafteo\.com\/sitemap\.xml/)
for (const locale of locales.filter(locale => locale !== 'en')) assert.ok(llms.includes(`(${siteUrl}/${locale})`), `llms.txt links the ${locale} home page`)
const vercel = JSON.parse(await readFile('vercel.json', 'utf8'))
assert.ok(vercel.redirects.some(rule => rule.permanent && rule.has?.[0]?.value === 'www.adrafteo.com' && rule.destination.startsWith(siteUrl)), 'www redirects to the canonical host')
const png = await readFile('public/og-image.png')
assert.equal(png.subarray(1, 4).toString(), 'PNG')
assert.equal(png.readUInt32BE(16), 1200)
assert.equal(png.readUInt32BE(20), 630)
// The published numerical example must agree with the real business calculations.
const example = { purchase_price: 60, sale_price: 100, selling_fees: 18, status: 'sold' }
assert.equal(getItemProfit(example), 22)
assert.ok(Math.abs(getItemRoi(example) - 36.6666666667) < 0.001)
// The import shipment guide must agree with the real allocation code.
const items = [{ id: 'jacket', base_purchase_price: 120, quantity: 1 }, { id: 'sneakers', base_purchase_price: 80, quantity: 1 }]
const selected = { jacket: 1, sneakers: 1 }
const shipment = { forwarder_to_home: 30, vat_mode: 'automatic', vat_rate: 20 }
shipment.vat_amount = getShipmentVatAmount(shipment, 200)
assert.equal(shipment.vat_amount, 40)
assert.equal(getShipmentTotal(shipment), 70)
assert.deepEqual(allocateShipmentCosts(items, selected, { ...shipment, allocation_method: 'value' }).map(row => row.allocated_cost), [42, 28])
assert.deepEqual(allocateShipmentCosts(items, selected, { ...shipment, allocation_method: 'equal' }).map(row => row.allocated_cost), [35, 35])
console.log(`SEO checks passed for ${Object.keys(publicRoutes).length} public pages in ${locales.length} languages: lang, hreflang, sitemap alternates, FAQ schemas, private shell, image and worked examples.`)
