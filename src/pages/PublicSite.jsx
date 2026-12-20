import { Footer, FaqPage, LegalPage, PricingPage } from './PublicPages'
import { LandingPage } from './LandingPage'
import { LanguageMenu } from '../components/LanguageMenu'
import { splitLocale } from '../lib/locales'
import { articleMeta, author, featurePaths, guidePaths, translatedOn } from '../lib/site'
import { SiteProvider, useSite } from '../lib/site-context'

function Block({ block }) {
  if (typeof block === 'string') return <p>{block}</p>
  if (block.list) return <ul>{block.list.map(item => <li key={item}>{item}</li>)}</ul>
  if (block.steps) return <ol>{block.steps.map(item => <li key={item}>{item}</li>)}</ol>
  if (block.code) return <pre className="content-code"><code>{block.code}</code></pre>
  if (block.table) {
    return <div className="content-table-wrap"><table className="content-table">
      <thead><tr>{block.table.head.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{block.table.rows.map(row => <tr key={row[0]}>{row.map((cell, index) => index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>)}</tr>)}</tbody>
    </table></div>
  }
  return null
}

function PublicNav() {
  const { t, lp } = useSite()
  return <nav className="public-nav" aria-label={t.ui.primaryNav}>
    <a href={lp('/')} className="public-brand">Adrafteo</a>
    <a href={lp('/listing-templates')}>{t.ui.nav.templates}</a><a href={lp('/reseller-inventory')}>{t.ui.nav.inventory}</a>
    <a href={lp('/ebay-watch')}>{t.ui.nav.ebayWatch}</a><a href={lp('/guides')}>{t.ui.nav.guides}</a>
    <a href={lp('/pricing')}>{t.ui.nav.pricing}</a><a href="/app">{t.ui.nav.workspace}</a>
    <LanguageMenu />
  </nav>
}

function Breadcrumbs({ title }) {
  const { t, lp, path } = useSite()
  const trail = [[t.ui.breadcrumbHome, lp('/')]]
  if (articleMeta[path]?.kind === 'guide') trail.push([t.ui.breadcrumbGuides, lp('/guides')])
  trail.push([title, lp(path)])
  return <nav className="breadcrumbs" aria-label={t.ui.breadcrumb}><ol>
    {trail.map(([name, href], index) => <li key={href}>{index === trail.length - 1 ? <span aria-current="page">{name}</span> : <a href={href}>{name}</a>}</li>)}
  </ol></nav>
}

function ContentShell({ title, children }) {
  const { t } = useSite()
  return <>
    <a className="skip-link" href="#main-content">{t.ui.skip}</a>
    <main className="legal-shell content-page" id="main-content">
      <PublicNav />
      <Breadcrumbs title={title} />
      {children}
      <Footer />
    </main>
  </>
}

function GuidesHub() {
  const { t, lp } = useSite()
  const hub = t.guidesHub
  return <ContentShell title={hub.title}>
    <article className="legal-page">
      <header>
        <p className="eyebrow">{hub.eyebrow}</p>
        <h1>{hub.title}</h1>
        <p className="legal-page__intro">{hub.intro}</p>
      </header>
      {guidePaths.map(path => <section key={path} className="legal-page__section">
        <h2><a href={lp(path)}>{t.articles[path].title}</a></h2>
        <p>{t.articles[path].description}</p>
      </section>)}
      <aside className="related-pages" aria-label={hub.features}>
        <h2>{hub.features}</h2>
        <ul>{featurePaths.map(url => <li key={url}><a href={lp(url)}>{t.articles[url].title}</a></li>)}</ul>
      </aside>
    </article>
  </ContentShell>
}

function NotFound() {
  const { t, lp } = useSite()
  return <main className="legal-shell"><h1>{t.ui.notFound.title}</h1><p>{t.ui.notFound.text}</p><a href={lp('/')}>{t.ui.notFound.back}</a><Footer /></main>
}

function ArticlePage() {
  const { t, lp, path, locale } = useSite()
  const article = t.articles[path]
  const meta = articleMeta[path]
  const guide = meta.kind === 'guide'
  const updated = locale === 'en' ? meta.updated : translatedOn
  const related = (guide ? [...guidePaths, ...featurePaths] : [...featurePaths, ...guidePaths]).filter(url => url !== path)
  return (
    <ContentShell title={article.title}>
      <article className="legal-page">
        <header>
          <p className="eyebrow">{t.ui.eyebrow[meta.kind]}</p>
          <h1>{article.title}</h1>
          <p className="legal-page__intro">{article.intro}</p>
          {guide ? <p className="article-byline">{t.ui.byline.by} <a href={lp('/about')} rel="author">{author.name}</a>{t.ui.byline.role} · {t.ui.byline.updated} <time dateTime={updated}>{t.formatDate(updated)}</time></p> : null}
        </header>
        {article.sections.map(([heading, body]) => <section key={heading} className="legal-page__section">
          <h2>{heading}</h2>
          {(Array.isArray(body) ? body : [body]).map((block, index) => <Block key={index} block={block} />)}
        </section>)}
        {article.faq ? <section className="legal-page__section">
          <h2>{t.ui.questions}</h2>
          <div className="faq-list">{article.faq.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
        </section> : null}
        <section className="legal-page__section">
          <h2>{t.ui.tryTitle}</h2>
          <p>{t.ui.tryText}</p>
          <a className="button button--primary" href="/app">{t.ui.tryCta}</a>
          <p>{t.ui.independence}</p>
        </section>
        <aside className="related-pages" aria-label={t.ui.relatedLabel}>
          <h2>{t.ui.related}</h2>
          <ul>{related.map(url => <li key={url}><a href={lp(url)}>{t.articles[url].title}</a></li>)}</ul>
        </aside>
      </article>
    </ContentShell>
  )
}

function Page() {
  const { path, locale } = useSite()
  if (path === '/') return <LandingPage />
  if (path === '/faq') return <FaqPage />
  if (path === '/pricing') return <PricingPage />
  if (path === '/guides') return <GuidesHub />
  const legalKey = locale === 'en' ? { '/legal': 'mentions', '/privacy': 'confidentialite', '/terms': 'cgu' }[path] : null
  if (legalKey) return <LegalPage page={legalKey} />
  if (articleMeta[path]) return <ArticlePage />
  return <NotFound />
}

// fullPath is the address with its language prefix ('/fr/faq'); content is that language's module.
export function PublicSite({ path: fullPath = '/', content }) {
  const { locale, path } = splitLocale(fullPath)
  return <SiteProvider locale={locale} path={path} content={content}><Page /></SiteProvider>
}
