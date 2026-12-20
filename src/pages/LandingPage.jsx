import { lazy, Suspense, useState } from 'react'
import { faqItems, guidePaths, articles, productSummary } from '../lib/public-content'
import { getOAuthReturnError } from '../lib/auth'
import { Icon } from '../components/Icon'
import { Footer } from './PublicPages'
import '../styles/landing.css'

const AuthPanel = lazy(() => import('../components/Account').then(m => ({ default: m.AuthPanel })))
const FeedbackPanel = lazy(() => import('../components/FeedbackPanel').then(m => ({ default: m.FeedbackPanel })))

const marketplaces = ['Vinted', 'eBay', 'Depop', 'Leboncoin', 'Vestiaire Collective', 'Etsy', 'Facebook Marketplace']

const before = [
  'Retyping the same description for every item',
  'Costs scattered across notes, emails and spreadsheets',
  'Guessing your profit once fees and shipping are paid',
  'Refreshing eBay searches all day for a good deal',
]
const after = [
  'Fill four fields and copy a finished listing',
  'Every cost attached to its item, counted once',
  'Real profit and ROI recorded with every sale',
  'A Telegram or push alert when a new match appears',
]

const principles = [
  ['check', 'You stay in control', 'Nothing is posted for you. Review every listing, then paste it yourself.'],
  ['variable', 'No AI required', 'Templates are filled in your browser from your own words.'],
  ['lock', 'Private by default', 'Your templates and inventory belong to your account only.'],
  ['tag', 'Free during beta', 'Every feature included. No payment, no card.'],
]

const statusRows = [
  ['Carhartt Detroit jacket', 'In transit', 'transit', '€58.00'],
  ['Nike Tech fleece · M', 'Listed', 'listed', '€32.50'],
  ['Levi’s 501 · W32', 'Sold', 'sold', '€18.00'],
  ['Bundle · 4 tees', 'In stock', 'stock', '€21.00'],
]

function Highlight({ children }) {
  return <span className="lp-mark">{children}</span>
}

function HeroVisual() {
  return (
    <div className="lp-visual" role="img" aria-label="Adrafteo turning a listing template into a ready-to-copy listing, with a sale showing its profit and an eBay new-listing alert">
      <div className="lp-window">
        <div className="lp-window__bar">
          <span className="lp-dots" aria-hidden="true"><i /><i /><i /></span>
          <span>Generate listing · Sneakers &amp; streetwear</span>
        </div>
        <div className="lp-window__body">
          <div className="lp-template">
            <span className="lp-label">Template</span>
            <p><b>[Brand]</b> <b>[Item]</b> — size <b>[Size]</b></p>
            <p className="lp-muted">Condition: <b>[Condition]</b>. Measurements on request. Smoke-free home.</p>
          </div>
          <div className="lp-fields">
            {[['Brand', 'Nike'], ['Item', 'Tech fleece'], ['Size', 'M'], ['Condition', 'Very good']].map(([label, value]) => (
              <div key={label} className="lp-field"><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
          <div className="lp-output">
            <span className="lp-label">Ready to copy</span>
            <strong>Nike Tech fleece — size M<span className="lp-caret" aria-hidden="true" /></strong>
            <p>Condition: Very good. Measurements on request. Smoke-free home.</p>
            <span className="lp-copied"><Icon name="check" size={14} /> Copied</span>
          </div>
        </div>
      </div>
      <div className="lp-float lp-float--profit">
        <span className="lp-float__kicker">Sold · Nike Tech fleece</span>
        <strong>+€22.00</strong>
        <span className="lp-roi">ROI 36.7%</span>
        <span className="lp-meter" aria-hidden="true"><i /></span>
      </div>
      <div className="lp-float lp-float--alert">
        <span className="lp-float__icon"><Icon name="bell" size={16} /></span>
        <span>
          <span className="lp-float__kicker">eBay Watch · New match</span>
          <strong>Carhartt Detroit jacket · $64</strong>
        </span>
      </div>
    </div>
  )
}

export function LandingPage({ onAuthenticated = () => window.location.assign('/app') }) {
  const [showAuth, setShowAuth] = useState(() =>
    Boolean(getOAuthReturnError(typeof window === 'undefined' ? null : window.location)),
  )
  const [showFeedback, setShowFeedback] = useState(false)

  if (showAuth) {
    return <Suspense fallback={<main className="auth-shell"><p>Loading sign in...</p></main>}><AuthPanel onAuthenticated={onAuthenticated} onBack={() => setShowAuth(false)} /></Suspense>
  }

  const start = () => setShowAuth(true)

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="lp">
        <header className="lp-nav">
          <nav className="lp-nav__inner" aria-label="Primary navigation">
            <a className="lp-brand" href="/" aria-label="Adrafteo home">
              <img src="/icon-192.png" alt="" width="32" height="32" />
              <span>Adrafteo</span>
            </a>
            <div className="lp-nav__links">
              <a href="#features">Features</a>
              <a href="#how-it-works">How it works</a>
              <a href="/guides">Guides</a>
              <a href="/pricing">Pricing</a>
              <a href="/faq">FAQ</a>
            </div>
            <div className="lp-nav__actions">
              <a className="lp-link-quiet" href="/app">Workspace</a>
              <button type="button" className="lp-btn lp-btn--quiet" onClick={start}>Sign in</button>
              <button type="button" className="lp-btn lp-btn--primary lp-btn--small" onClick={start}>Get started</button>
            </div>
          </nav>
        </header>

        <main id="main-content">
          <section className="lp-hero" id="top">
            <div className="lp-hero__copy">
              <p className="lp-pill"><span className="lp-pill__dot" aria-hidden="true" />Free during beta · for Vinted, eBay and Depop resellers</p>
              <h1>Write the listing once. <Highlight>Know what every sale earns.</Highlight></h1>
              <p className="lp-lede">
                Reusable listing templates, an inventory that tracks every cost, real profit per item and eBay new-listing alerts. The resale workspace that replaces your notes, spreadsheets and copy-paste.
              </p>
              <div className="lp-hero__actions">
                <button type="button" className="lp-btn lp-btn--primary" onClick={start}>Create a free workspace <span aria-hidden="true">→</span></button>
                <a className="lp-btn lp-btn--ghost" href="#how-it-works">See how it works</a>
              </div>
              <ul className="lp-assurances">
                <li><Icon name="check" size={14} /> No payment required</li>
                <li><Icon name="check" size={14} /> No AI needed</li>
                <li><Icon name="check" size={14} /> Your data stays private</li>
              </ul>
            </div>
            <HeroVisual />
          </section>

          <section className="lp-markets" aria-label="Marketplaces">
            <p>Paste-ready listings for</p>
            <ul>{marketplaces.map(name => <li key={name}>{name}</li>)}</ul>
          </section>

          <section className="lp-section lp-compare" aria-labelledby="compare-heading">
            <div className="lp-heading lp-heading--center">
              <p className="lp-kicker">The problem</p>
              <h2 id="compare-heading">Five tabs open for one sale? <em>Not anymore.</em></h2>
            </div>
            <div className="lp-compare__grid">
              <div className="lp-compare__card lp-compare__card--before">
                <h3>Without Adrafteo</h3>
                <ul>{before.map(item => <li key={item}><Icon name="x" size={16} />{item}</li>)}</ul>
              </div>
              <div className="lp-compare__card lp-compare__card--after">
                <h3>With Adrafteo</h3>
                <ul>{after.map(item => <li key={item}><Icon name="check" size={16} />{item}</li>)}</ul>
              </div>
            </div>
          </section>

          <section className="lp-section" id="how-it-works" aria-labelledby="how-heading">
            <div className="lp-heading lp-heading--center">
              <p className="lp-kicker">How it works</p>
              <h2 id="how-heading">From template to listing in three steps.</h2>
            </div>
            <ol className="lp-steps">
              <li>
                <span className="lp-steps__num">1</span>
                <h3>Write your template once</h3>
                <p>Keep the parts you always repeat. Put the details that change in brackets.</p>
                <div className="lp-steps__demo lp-code">[Brand] [Item] — size [Size]<br />Condition: [Condition]</div>
              </li>
              <li>
                <span className="lp-steps__num">2</span>
                <h3>Fill only what changes</h3>
                <p>Adrafteo asks for each variable. Cross variables prefill the ones you reuse everywhere.</p>
                <div className="lp-steps__demo">
                  <div className="lp-field"><span>Brand</span><strong>Levi’s</strong></div>
                  <div className="lp-field"><span>Size</span><strong>W32 L34</strong></div>
                </div>
              </li>
              <li>
                <span className="lp-steps__num">3</span>
                <h3>Copy, paste, sell</h3>
                <p>Review the finished title and description, then paste them into any marketplace.</p>
                <div className="lp-steps__demo lp-steps__demo--result"><strong>Levi’s 501 — size W32 L34</strong><span className="lp-copied"><Icon name="copy" size={14} /> Copy listing</span></div>
              </li>
            </ol>
          </section>

          <section className="lp-section" id="features" aria-labelledby="features-heading">
            <div className="lp-heading">
              <p className="lp-kicker">Features</p>
              <h2 id="features-heading">Everything between the purchase and the sale.</h2>
              <p className="lp-heading__sub">{productSummary}</p>
            </div>
            <div className="lp-bento">
              <article className="lp-tile lp-tile--templates">
                <div className="lp-tile__text">
                  <span className="lp-tile__icon"><Icon name="templates" size={18} /></span>
                  <h3>Reusable listing templates</h3>
                  <p>Save your best titles and descriptions, duplicate them, and link them to inventory items so matching details fill themselves in.</p>
                  <a href="/listing-templates">Explore listing templates <span aria-hidden="true">→</span></a>
                </div>
                <ul className="lp-mini-list" aria-hidden="true">
                  <li><b>Sneakers</b><span>6 variables</span></li>
                  <li><b>Vintage denim</b><span>5 variables</span></li>
                  <li><b>Bundle · 4 items</b><span>4 variables</span></li>
                </ul>
              </article>
              <article className="lp-tile lp-tile--inventory">
                <span className="lp-tile__icon"><Icon name="inventory" size={18} /></span>
                <h3>Inventory and lots</h3>
                <p>Items, quantities and lots with a status for every stage.</p>
                <ul className="lp-status-list" aria-hidden="true">
                  {statusRows.map(([name, label, tone, cost]) => <li key={name}><span>{name}</span><em className={`lp-status lp-status--${tone}`}>{label}</em><b>{cost}</b></li>)}
                </ul>
                <a href="/reseller-inventory">Explore inventory tracking <span aria-hidden="true">→</span></a>
              </article>
              <article className="lp-tile">
                <span className="lp-tile__icon"><Icon name="overview" size={18} /></span>
                <h3>Profit and ROI</h3>
                <p>Every fee and shipping cost, so you know what each sale really earned.</p>
                <div className="lp-bignum" aria-hidden="true"><strong>36.67%</strong><span>ROI on a €60 item sold for €100</span></div>
                <a href="/reseller-profit-tracking">Explore profit tracking <span aria-hidden="true">→</span></a>
              </article>
              <article className="lp-tile">
                <span className="lp-tile__icon"><Icon name="truck" size={18} /></span>
                <h3>Import shipments</h3>
                <p>Split forwarding, delivery and VAT across items by value, per unit or manually.</p>
                <div className="lp-split" aria-hidden="true">
                  <div className="lp-split__bar"><i style={{ width: '60%' }}>€42</i><i style={{ width: '40%' }}>€28</i></div>
                  <div className="lp-split__legend"><span>Jacket</span><span>Sneakers</span></div>
                </div>
                <a href="/import-shipment-costs">Explore import cost allocation <span aria-hidden="true">→</span></a>
              </article>
              <article className="lp-tile">
                <span className="lp-tile__icon"><Icon name="message" size={18} /></span>
                <h3>Claude connector</h3>
                <p>Ask Claude about your stock and margins, or prepare listings from your templates.</p>
                <div className="lp-chat" aria-hidden="true">
                  <span className="lp-chat__you">Which items have been in stock the longest?</span>
                  <span className="lp-chat__ai">3 items for over 60 days. The oldest is the Patagonia fleece…</span>
                </div>
                <a href="/claude-connector">Explore the Claude connector <span aria-hidden="true">→</span></a>
              </article>
              <article className="lp-tile lp-tile--watch">
                <div className="lp-tile__text">
                  <span className="lp-tile__icon"><Icon name="watch" size={18} /></span>
                  <h3>eBay new-listing alerts</h3>
                  <p>Save eBay.com searches with keywords, excluded words, price, condition and format. Get each new match on Telegram or as a push notification, checked as often as every 3 minutes.</p>
                  <a href="/ebay-watch">Explore eBay Watch <span aria-hidden="true">→</span></a>
                </div>
                <ul className="lp-notifs" aria-hidden="true">
                  <li><Icon name="send" size={15} /><span><b>Arc’teryx Beta jacket</b> · $89 · Buy It Now</span><time>now</time></li>
                  <li><Icon name="bell" size={15} /><span><b>Stone Island overshirt</b> · $72 · Auction</span><time>3 min</time></li>
                  <li><Icon name="send" size={15} /><span><b>Ralph Lauren knit · L</b> · $25</span><time>9 min</time></li>
                </ul>
              </article>
            </div>
          </section>

          <section className="lp-section lp-receipt-section" aria-labelledby="profit-heading">
            <div className="lp-receipt-copy">
              <p className="lp-kicker">Know your numbers</p>
              <h2 id="profit-heading">A sale price is not a profit.</h2>
              <p>Adrafteo adds every acquisition cost once, subtracts commission and the shipping you paid, then shows profit and ROI per item. Forecasts stay separate from real results.</p>
              <a className="lp-arrow-link" href="/guides/resale-cost-and-profit">Read the worked example <span aria-hidden="true">→</span></a>
            </div>
            <div className="lp-receipt">
              <div className="lp-receipt__head"><span>Nike Tech fleece</span><em className="lp-status lp-status--sold">Sold</em></div>
              <dl>
                <div><dt>Purchase price</dt><dd>€45.00</dd></div>
                <div><dt>Delivery to you</dt><dd>€5.00</dd></div>
                <div><dt>Lot shipping share</dt><dd>€4.00</dd></div>
                <div><dt>Import shipment share</dt><dd>€6.00</dd></div>
                <div className="lp-receipt__total"><dt>Total cost</dt><dd>€60.00</dd></div>
                <div><dt>Sale price</dt><dd>€100.00</dd></div>
                <div><dt>Commission</dt><dd>−€13.00</dd></div>
                <div><dt>Shipping you paid</dt><dd>−€5.00</dd></div>
              </dl>
              <div className="lp-receipt__result">
                <div><span>Profit</span><strong>€22.00</strong></div>
                <div><span>ROI</span><strong>36.67%</strong></div>
              </div>
            </div>
          </section>

          <section className="lp-section" aria-labelledby="principles-heading">
            <div className="lp-heading lp-heading--center">
              <p className="lp-kicker">Built for independent sellers</p>
              <h2 id="principles-heading">Simple tools you can trust.</h2>
            </div>
            <ul className="lp-principles">
              {principles.map(([icon, title, text]) => <li key={title}><span className="lp-tile__icon"><Icon name={icon} size={18} /></span><h3>{title}</h3><p>{text}</p></li>)}
            </ul>
          </section>

          <section className="lp-section lp-guides" aria-labelledby="guides-heading">
            <div className="lp-heading">
              <p className="lp-kicker">Free guides</p>
              <h2 id="guides-heading">Learn the admin side of reselling.</h2>
            </div>
            <div className="lp-guides__grid">
              {guidePaths.map(path => <a key={path} className="lp-guide" href={path}><span className="lp-label">Guide</span><strong>{articles[path].title}</strong><span>{articles[path].description}</span></a>)}
            </div>
          </section>

          <section className="lp-section lp-faq" aria-labelledby="faq-heading">
            <div className="lp-heading">
              <p className="lp-kicker">FAQ</p>
              <h2 id="faq-heading">Questions before you start?</h2>
              <p className="lp-heading__sub">Still unsure? <a href="/faq">Read the full FAQ</a> or <a href="mailto:adrafteo@gmail.com">send us a message</a>.</p>
            </div>
            <div className="lp-faq__list">
              {faqItems.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
            </div>
          </section>

          <section className="lp-cta" aria-labelledby="cta-heading">
            <h2 id="cta-heading">Start with one template.<br /><em>Keep the rest organised.</em></h2>
            <p>Free during the beta. No payment required.</p>
            <div className="lp-hero__actions">
              <button type="button" className="lp-btn lp-btn--primary" onClick={start}>Create a free workspace <span aria-hidden="true">→</span></button>
              <button type="button" className="lp-btn lp-btn--light" onClick={() => setShowFeedback(true)}>Give a Feedback!</button>
            </div>
          </section>
          {showFeedback ? <Suspense fallback={<p role="status">Loading feedback...</p>}><FeedbackPanel onClose={() => setShowFeedback(false)} /></Suspense> : null}
        </main>
        <div className="lp-footer"><Footer /></div>
      </div>
    </>
  )
}
