import { Footer, FaqPage, LegalPage, PricingPage } from './PublicPages'
import { LandingPage } from './LandingPage'
import { articles, author, breadcrumbs, featurePaths, guidePaths, publicRoutes } from '../lib/public-content'

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const formatDate = value => {
  const [year, month, day] = value.split('-').map(Number)
  return `${day} ${months[month - 1]} ${year}`
}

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
  return <nav className="public-nav" aria-label="Primary navigation">
    <a href="/" className="public-brand">Adrafteo</a>
    <a href="/listing-templates">Templates</a><a href="/reseller-inventory">Inventory</a>
    <a href="/ebay-watch">eBay Watch</a><a href="/guides">Guides</a>
    <a href="/pricing">Pricing</a><a href="/app">Workspace</a>
  </nav>
}

function Breadcrumbs({ path }) {
  const trail = breadcrumbs(path)
  return <nav className="breadcrumbs" aria-label="Breadcrumb"><ol>
    {trail.map(([name, href], index) => <li key={href}>{index === trail.length - 1 ? <span aria-current="page">{name}</span> : <a href={href}>{name}</a>}</li>)}
  </ol></nav>
}

function ContentShell({ path, children }) {
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <main className="legal-shell content-page" id="main-content">
      <PublicNav />
      <Breadcrumbs path={path} />
      {children}
      <Footer />
    </main>
  </>
}

function GuidesHub() {
  return <ContentShell path="/guides">
    <article className="legal-page">
      <header>
        <p className="eyebrow">Adrafteo practical guides</p>
        <h1>Reseller guides</h1>
        <p className="legal-page__intro">Worked examples for the everyday work of reselling: writing listings faster, counting every cost once and knowing what each sale really earned.</p>
      </header>
      {guidePaths.map(path => <section key={path} className="legal-page__section">
        <h2><a href={path}>{articles[path].title}</a></h2>
        <p>{articles[path].description}</p>
      </section>)}
      <aside className="related-pages" aria-label="Product features">
        <h2>Product features</h2>
        <ul>{featurePaths.map(url => <li key={url}><a href={url}>{articles[url].title}</a></li>)}</ul>
      </aside>
    </article>
  </ContentShell>
}

export function PublicSite({ path = '/' }) {
  if (path === '/') return <LandingPage />
  if (path === '/faq') return <FaqPage />
  if (path === '/pricing') return <PricingPage />
  if (path === '/guides') return <GuidesHub />
  const legalKey = { '/legal': 'mentions', '/privacy': 'confidentialite', '/terms': 'cgu' }[path]
  if (legalKey) return <LegalPage page={legalKey} />
  const article = articles[path]
  if (!article || !publicRoutes[path]) return <main className="legal-shell"><h1>Page not found</h1><p>This address does not match a page on Adrafteo.</p><a href="/">Return home</a><Footer /></main>
  const guide = article.kind === 'guide'
  const related = (guide ? [...guidePaths, ...featurePaths] : [...featurePaths, ...guidePaths]).filter(url => url !== path)
  return (
    <ContentShell path={path}>
      <article className="legal-page">
        <header>
          <p className="eyebrow">{guide ? 'Adrafteo practical guides' : article.kind === 'about' ? 'About' : 'Built for independent resellers'}</p>
          <h1>{article.title}</h1>
          <p className="legal-page__intro">{article.intro}</p>
          {guide ? <p className="article-byline">By <a href="/about" rel="author">{author.name}</a>, Adrafteo creator · Updated <time dateTime={article.updated}>{formatDate(article.updated)}</time></p> : null}
        </header>
        {article.sections.map(([heading, body]) => <section key={heading} className="legal-page__section">
          <h2>{heading}</h2>
          {(Array.isArray(body) ? body : [body]).map((block, index) => <Block key={index} block={block} />)}
        </section>)}
        {article.faq ? <section className="legal-page__section">
          <h2>Questions</h2>
          <div className="faq-list">{article.faq.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
        </section> : null}
        <section className="legal-page__section">
          <h2>Try the workflow in Adrafteo</h2>
          <p>Listing templates, inventory, import costs, profit tracking, eBay Watch and the Claude connector are included free during the beta. No payment is required.</p>
          <a className="button button--primary" href="/app">Open your workspace</a>
          <p>Adrafteo is an independent tool. Marketplace and assistant names describe where you can use it; they do not imply affiliation.</p>
        </section>
        <aside className="related-pages" aria-label="Related pages">
          <h2>Continue exploring</h2>
          <ul>{related.map(url => <li key={url}><a href={url}>{articles[url].title}</a></li>)}</ul>
        </aside>
      </article>
    </ContentShell>
  )
}
