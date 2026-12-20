import { lazy, Suspense, useState } from 'react'
import { getOAuthReturnError } from '../lib/auth'
import { guidePaths } from '../lib/site'
import { fill, useSite } from '../lib/site-context'
import { Icon } from '../components/Icon'
import { LanguageMenu } from '../components/LanguageMenu'
import { Footer } from './PublicPages'
import '../styles/landing.css'

const AuthPanel = lazy(() => import('../components/Account').then(m => ({ default: m.AuthPanel })))
const FeedbackPanel = lazy(() => import('../components/FeedbackPanel').then(m => ({ default: m.FeedbackPanel })))

function Highlight({ children }) {
  return <span className="lp-mark">{children}</span>
}

// Renders template text with each [Variable] highlighted.
function Tokens({ text }) {
  return text.split(/(\[[^\]]+\])/).map((part, index) => part.startsWith('[') ? <b key={index}>{part}</b> : part)
}

function HeroVisual() {
  const v = useSite().t.landing.visual
  return (
    <div className="lp-visual" role="img" aria-label={v.label}>
      <div className="lp-window">
        <div className="lp-window__bar">
          <span className="lp-dots" aria-hidden="true"><i /><i /><i /></span>
          <span>{v.bar}</span>
        </div>
        <div className="lp-window__body">
          <div className="lp-template">
            <span className="lp-label">{v.template}</span>
            <p><Tokens text={v.templateTitle} /></p>
            <p className="lp-muted"><Tokens text={v.templateBody} /></p>
          </div>
          <div className="lp-fields">
            {v.fields.map(([label, value]) => (
              <div key={label} className="lp-field"><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
          <div className="lp-output">
            <span className="lp-label">{v.output}</span>
            <strong>{v.outputTitle}<span className="lp-caret" aria-hidden="true" /></strong>
            <p>{v.outputBody}</p>
            <span className="lp-copied"><Icon name="check" size={14} /> {v.copied}</span>
          </div>
        </div>
      </div>
      <div className="lp-float lp-float--profit">
        <span className="lp-float__kicker">{v.sold}</span>
        <strong>{v.profit}</strong>
        <span className="lp-roi">{v.roi}</span>
        <span className="lp-meter" aria-hidden="true"><i /></span>
      </div>
      <div className="lp-float lp-float--alert">
        <span className="lp-float__icon"><Icon name="bell" size={16} /></span>
        <span>
          <span className="lp-float__kicker">{v.alert}</span>
          <strong>{v.alertTitle}</strong>
        </span>
      </div>
    </div>
  )
}

export function LandingPage({ onAuthenticated = () => window.location.assign('/app') }) {
  const { t, lp } = useSite()
  const l = t.landing
  const f = l.features
  const [showAuth, setShowAuth] = useState(() =>
    Boolean(getOAuthReturnError(typeof window === 'undefined' ? null : window.location)),
  )
  const [showFeedback, setShowFeedback] = useState(false)

  if (showAuth) {
    return <Suspense fallback={<main className="auth-shell"><p>{l.loadingSignIn}</p></main>}><AuthPanel onAuthenticated={onAuthenticated} onBack={() => setShowAuth(false)} /></Suspense>
  }

  const start = () => setShowAuth(true)
  const arrow = <span aria-hidden="true">→</span>

  return (
    <>
      <a className="skip-link" href="#main-content">{t.ui.skip}</a>
      <div className="lp">
        <header className="lp-nav">
          <nav className="lp-nav__inner" aria-label={t.ui.primaryNav}>
            <a className="lp-brand" href={lp('/')} aria-label={l.home}>
              <img src="/icon-192.png" alt="" width="32" height="32" />
              <span>Adrafteo</span>
            </a>
            <div className="lp-nav__links">
              <a href="#features">{l.nav.features}</a>
              <a href="#how-it-works">{l.nav.how}</a>
              <a href={lp('/guides')}>{l.nav.guides}</a>
              <a href={lp('/pricing')}>{l.nav.pricing}</a>
              <a href={lp('/faq')}>{l.nav.faq}</a>
            </div>
            <div className="lp-nav__actions">
              <LanguageMenu className="lang-menu--landing" />
              <a className="lp-link-quiet" href="/app">{l.nav.workspace}</a>
              <button type="button" className="lp-btn lp-btn--quiet" onClick={start}>{l.nav.signIn}</button>
              <button type="button" className="lp-btn lp-btn--primary lp-btn--small" onClick={start}>{l.nav.start}</button>
            </div>
          </nav>
        </header>

        <main id="main-content">
          <section className="lp-hero" id="top">
            <div className="lp-hero__copy">
              <p className="lp-pill"><span className="lp-pill__dot" aria-hidden="true" />{l.pill}</p>
              <h1>{l.title} <Highlight>{l.titleHighlight}</Highlight></h1>
              <p className="lp-lede">{l.lede}</p>
              <div className="lp-hero__actions">
                <button type="button" className="lp-btn lp-btn--primary" onClick={start}>{l.create} {arrow}</button>
                <a className="lp-btn lp-btn--ghost" href="#how-it-works">{l.see}</a>
              </div>
              <ul className="lp-assurances">
                {l.assurances.map(item => <li key={item}><Icon name="check" size={14} /> {item}</li>)}
              </ul>
            </div>
            <HeroVisual />
          </section>

          <section className="lp-markets" aria-label={l.marketsLabel}>
            <p>{l.markets}</p>
            <ul>{l.marketplaces.map(name => <li key={name}>{name}</li>)}</ul>
          </section>

          <section className="lp-section lp-compare" aria-labelledby="compare-heading">
            <div className="lp-heading lp-heading--center">
              <p className="lp-kicker">{l.compare.kicker}</p>
              <h2 id="compare-heading">{l.compare.title} <em>{l.compare.titleEm}</em></h2>
            </div>
            <div className="lp-compare__grid">
              <div className="lp-compare__card lp-compare__card--before">
                <h3>{l.compare.without}</h3>
                <ul>{l.compare.before.map(item => <li key={item}><Icon name="x" size={16} />{item}</li>)}</ul>
              </div>
              <div className="lp-compare__card lp-compare__card--after">
                <h3>{l.compare.with}</h3>
                <ul>{l.compare.after.map(item => <li key={item}><Icon name="check" size={16} />{item}</li>)}</ul>
              </div>
            </div>
          </section>

          <section className="lp-section" id="how-it-works" aria-labelledby="how-heading">
            <div className="lp-heading lp-heading--center">
              <p className="lp-kicker">{l.how.kicker}</p>
              <h2 id="how-heading">{l.how.title}</h2>
            </div>
            <ol className="lp-steps">
              <li>
                <span className="lp-steps__num">1</span>
                <h3>{l.how.steps[0][0]}</h3>
                <p>{l.how.steps[0][1]}</p>
                <div className="lp-steps__demo lp-code">{l.how.code[0]}<br />{l.how.code[1]}</div>
              </li>
              <li>
                <span className="lp-steps__num">2</span>
                <h3>{l.how.steps[1][0]}</h3>
                <p>{l.how.steps[1][1]}</p>
                <div className="lp-steps__demo">
                  {l.how.fields.map(([label, value]) => <div key={label} className="lp-field"><span>{label}</span><strong>{value}</strong></div>)}
                </div>
              </li>
              <li>
                <span className="lp-steps__num">3</span>
                <h3>{l.how.steps[2][0]}</h3>
                <p>{l.how.steps[2][1]}</p>
                <div className="lp-steps__demo lp-steps__demo--result"><strong>{l.how.result}</strong><span className="lp-copied"><Icon name="copy" size={14} /> {l.how.copy}</span></div>
              </li>
            </ol>
          </section>

          <section className="lp-section" id="features" aria-labelledby="features-heading">
            <div className="lp-heading">
              <p className="lp-kicker">{f.kicker}</p>
              <h2 id="features-heading">{f.title}</h2>
              <p className="lp-heading__sub">{t.productSummary}</p>
            </div>
            <div className="lp-bento">
              <article className="lp-tile lp-tile--templates">
                <div className="lp-tile__text">
                  <span className="lp-tile__icon"><Icon name="templates" size={18} /></span>
                  <h3>{f.templates.title}</h3>
                  <p>{f.templates.text}</p>
                  <a href={lp('/listing-templates')}>{f.templates.link} {arrow}</a>
                </div>
                <ul className="lp-mini-list" aria-hidden="true">
                  {f.templates.items.map(([name, count]) => <li key={name}><b>{name}</b><span>{count}</span></li>)}
                </ul>
              </article>
              <article className="lp-tile lp-tile--inventory">
                <span className="lp-tile__icon"><Icon name="inventory" size={18} /></span>
                <h3>{f.inventory.title}</h3>
                <p>{f.inventory.text}</p>
                <ul className="lp-status-list" aria-hidden="true">
                  {f.inventory.rows.map(([name, label, tone, cost]) => <li key={name}><span>{name}</span><em className={`lp-status lp-status--${tone}`}>{label}</em><b>{cost}</b></li>)}
                </ul>
                <a href={lp('/reseller-inventory')}>{f.inventory.link} {arrow}</a>
              </article>
              <article className="lp-tile">
                <span className="lp-tile__icon"><Icon name="overview" size={18} /></span>
                <h3>{f.profit.title}</h3>
                <p>{f.profit.text}</p>
                <div className="lp-bignum" aria-hidden="true"><strong>{f.profit.value}</strong><span>{f.profit.caption}</span></div>
                <a href={lp('/reseller-profit-tracking')}>{f.profit.link} {arrow}</a>
              </article>
              <article className="lp-tile">
                <span className="lp-tile__icon"><Icon name="truck" size={18} /></span>
                <h3>{f.imports.title}</h3>
                <p>{f.imports.text}</p>
                <div className="lp-split" aria-hidden="true">
                  <div className="lp-split__bar"><i style={{ width: '60%' }}>{f.imports.bars[0]}</i><i style={{ width: '40%' }}>{f.imports.bars[1]}</i></div>
                  <div className="lp-split__legend"><span>{f.imports.legend[0]}</span><span>{f.imports.legend[1]}</span></div>
                </div>
                <a href={lp('/import-shipment-costs')}>{f.imports.link} {arrow}</a>
              </article>
              <article className="lp-tile">
                <span className="lp-tile__icon"><Icon name="message" size={18} /></span>
                <h3>{f.claude.title}</h3>
                <p>{f.claude.text}</p>
                <div className="lp-chat" aria-hidden="true">
                  <span className="lp-chat__you">{f.claude.question}</span>
                  <span className="lp-chat__ai">{f.claude.answer}</span>
                </div>
                <a href={lp('/claude-connector')}>{f.claude.link} {arrow}</a>
              </article>
              <article className="lp-tile lp-tile--watch">
                <div className="lp-tile__text">
                  <span className="lp-tile__icon"><Icon name="watch" size={18} /></span>
                  <h3>{f.watch.title}</h3>
                  <p>{f.watch.text}</p>
                  <a href={lp('/ebay-watch')}>{f.watch.link} {arrow}</a>
                </div>
                <ul className="lp-notifs" aria-hidden="true">
                  {f.watch.alerts.map(([icon, name, details, time]) => <li key={name}><Icon name={icon} size={15} /><span><b>{name}</b> · {details}</span><time>{time}</time></li>)}
                </ul>
              </article>
            </div>
          </section>

          <section className="lp-section lp-receipt-section" aria-labelledby="profit-heading">
            <div className="lp-receipt-copy">
              <p className="lp-kicker">{l.receipt.kicker}</p>
              <h2 id="profit-heading">{l.receipt.title}</h2>
              <p>{l.receipt.text}</p>
              <a className="lp-arrow-link" href={lp('/guides/resale-cost-and-profit')}>{l.receipt.link} {arrow}</a>
            </div>
            <div className="lp-receipt">
              <div className="lp-receipt__head"><span>{l.receipt.item}</span><em className="lp-status lp-status--sold">{l.receipt.sold}</em></div>
              <dl>
                {l.receipt.costs.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                <div className="lp-receipt__total"><dt>{l.receipt.total[0]}</dt><dd>{l.receipt.total[1]}</dd></div>
                {l.receipt.sale.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
              <div className="lp-receipt__result">
                <div><span>{l.receipt.profit[0]}</span><strong>{l.receipt.profit[1]}</strong></div>
                <div><span>{l.receipt.roi[0]}</span><strong>{l.receipt.roi[1]}</strong></div>
              </div>
            </div>
          </section>

          <section className="lp-section" aria-labelledby="principles-heading">
            <div className="lp-heading lp-heading--center">
              <p className="lp-kicker">{l.principles.kicker}</p>
              <h2 id="principles-heading">{l.principles.title}</h2>
            </div>
            <ul className="lp-principles">
              {l.principles.items.map(([icon, title, text]) => <li key={title}><span className="lp-tile__icon"><Icon name={icon} size={18} /></span><h3>{title}</h3><p>{text}</p></li>)}
            </ul>
          </section>

          <section className="lp-section lp-guides" aria-labelledby="guides-heading">
            <div className="lp-heading">
              <p className="lp-kicker">{l.guides.kicker}</p>
              <h2 id="guides-heading">{l.guides.title}</h2>
            </div>
            <div className="lp-guides__grid">
              {guidePaths.map(path => <a key={path} className="lp-guide" href={lp(path)}><span className="lp-label">{l.guides.label}</span><strong>{t.articles[path].title}</strong><span>{t.articles[path].description}</span></a>)}
            </div>
          </section>

          <section className="lp-section lp-faq" aria-labelledby="faq-heading">
            <div className="lp-heading">
              <p className="lp-kicker">{l.faq.kicker}</p>
              <h2 id="faq-heading">{l.faq.title}</h2>
              <p className="lp-heading__sub">{fill(l.faq.sub, {
                faq: <a href={lp('/faq')}>{l.faq.faqLink}</a>,
                mail: <a href="mailto:adrafteo@gmail.com">{l.faq.mailLink}</a>,
              })}</p>
            </div>
            <div className="lp-faq__list">
              {t.faqItems.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
            </div>
          </section>

          <section className="lp-cta" aria-labelledby="cta-heading">
            <h2 id="cta-heading">{l.cta.title}<br /><em>{l.cta.titleEm}</em></h2>
            <p>{l.cta.text}</p>
            <div className="lp-hero__actions">
              <button type="button" className="lp-btn lp-btn--primary" onClick={start}>{l.create} {arrow}</button>
              <button type="button" className="lp-btn lp-btn--light" onClick={() => setShowFeedback(true)}>{l.cta.feedback}</button>
            </div>
          </section>
          {showFeedback ? <Suspense fallback={<p role="status">{l.loadingFeedback}</p>}><FeedbackPanel onClose={() => setShowFeedback(false)} /></Suspense> : null}
        </main>
        <div className="lp-footer"><Footer /></div>
      </div>
    </>
  )
}
