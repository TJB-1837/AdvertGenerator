import { fill, useSite } from '../lib/site-context'
import { LanguageLinks } from '../components/LanguageMenu'

export function Footer() {
  const { t, lp } = useSite()
  const f = t.ui.footer
  return <footer className="site-footer">
    <nav className="site-footer__nav" aria-label={t.ui.footerNav}>
      <a href={lp('/')}>{f.home}</a><a href={lp('/listing-templates')}>{f.listingTemplates}</a>
      <a href={lp('/reseller-inventory')}>{f.inventory}</a><a href={lp('/reseller-profit-tracking')}>{f.profit}</a>
      <a href={lp('/import-shipment-costs')}>{f.imports}</a><a href={lp('/ebay-watch')}>{f.ebayWatch}</a>
      <a href={lp('/claude-connector')}>{f.claude}</a><a href={lp('/guides')}>{f.guides}</a>
      <a href={lp('/pricing')}>{f.pricing}</a><a href={lp('/faq')}>{f.faq}</a><a href={lp('/about')}>{f.about}</a>
      <a href="/legal">{f.legal}</a><a href="/privacy">{f.privacy}</a><a href="/terms">{f.terms}</a>
    </nav>
    <LanguageLinks />
    <p className="site-footer__meta">{f.meta}</p>
  </footer>
}

const legalContent = {
  mentions: {
    title: 'Legal notice',
    intro:
      'This website is operated by an individual established in France. The information below must be completed by the editor before the final public launch.',
    blocks: [
      {
        heading: 'Website owner',
        body: '<p>First name and surname: Antoine MARMOL.</p><p>Status: private individual established in France.</p><p>Contact email: adrafteo@gmail.com.</p><p>Phone: None.</p>',
      },
      {
        heading: 'Host',
        body: '<p>Primary website host: Vercel, Inc.</p><p>Address: 340 S Lemon Ave #4133, Walnut, CA 91789, United States.</p><p>Database host: Supabase, Inc.</p><p>Main processing location: Ireland for the Supabase database, with application data hosted in Europe/United States depending on the Vercel region used.</p>',
      },
    ],
  },
  confidentialite: {
    title: 'Privacy policy',
    intro:
      'This policy describes the personal data processing carried out in connection with the Adrafteo service, based on the code currently present in the project.',
    blocks: [
      {
        heading: 'Data collected in the project code',
        body: '<p>The site collects the following data for the user account and service management: email address, password, Supabase identifier, template name, template title, template content, cross variables, inventory items (name, status, type, condition, purchase price, target sale price, sale price, fees, dates, platforms, notes), inventory lots, and feedback messages (name, email, message).</p><p>These data are stored in Supabase and linked to the connected user through <code>user_id</code> in the project tables.</p>',
      },
      {
        heading: 'Purposes',
        body: '<ul><li>Create and manage a user account.</li><li>Save personal templates and reusable variables.</li><li>Track inventory, purchases, sales, margins and lots.</li><li>Collect user feedback via the feedback form.</li><li>Ensure the security and correct operation of the service.</li></ul>',
      },
      {
        heading: 'Legal basis and retention period',
        body: "<p>For the user account and personal data storage, the legal basis is the performance of the service contract and account management.</p><p>Account data, templates, inventory and variables are kept while the account remains active and for up to two years after the user's last connection, unless the user requests earlier deletion.</p><p>Feedback messages are kept for up to 90 days after submission, then deleted from the feedback table unless a longer period is legally justified.</p>",
      },
      {
        heading: 'Recipients',
        body: '<p>Data are accessible to the user, the website editor, and the hosting providers: Supabase and Vercel.</p><p>Data are not transferred to a marketing tool or social network in the code identified today, but international transfers must be verified in the final Supabase and Vercel configuration.</p>',
      },
      {
        heading: 'Data subject rights',
        body: '<p>Under the GDPR, any person may request access, rectification, erasure, objection, restriction of processing and data portability.</p><p>To exercise these rights, contact: adrafteo@gmail.com.</p><p>You may also file a complaint with CNIL if you believe your rights are not respected.</p>',
      },
      {
        heading: 'How to exercise your rights',
        body: '<p>Send your request to <a href="mailto:adrafteo@gmail.com">adrafteo@gmail.com</a> with the subject line “GDPR request”. Describe the right you wish to exercise and the account email concerned. Additional information may be requested when necessary to verify your identity.</p><p>Requests are handled without undue delay and generally within one month of receipt. This period may be extended by up to two additional months for complex requests; you will be informed if an extension is necessary.</p>',
      },
    ],
  },
  cgu: {
    title: 'Terms of use',
    intro:
      'The following Terms apply to the Adrafteo service in its current version, which includes user account creation and personal template management.',
    blocks: [
      {
        heading: 'Service purpose',
        body: '<p>Adrafteo allows a user to create reusable templates for marketplace listings, fill in variables, and generate ready-to-copy listing text.</p>',
      },
      {
        heading: 'Access and registration',
        body: '<p>Access to the service requires creating an account using an email address and password. The user is responsible for the information provided and for the confidentiality of their password.</p>',
      },
      {
        heading: 'Use of the service',
        body: '<ul><li>Use the service only for lawful purposes.</li><li>Do not enter illegal, defamatory, or rights-infringing content.</li><li>Do not attempt to bypass the site’s security measures.</li></ul>',
      },
      {
        heading: 'Data and termination',
        body: '<p>Account data, templates and inventory are stored in the user account. The account can be deleted at any time by the user in the account management area, subject to the active deletion policy in Supabase.</p>',
      },
      {
        heading: 'Intellectual property',
        body: '<p>The site and its technical elements are the property of the editor. User-entered content remains the property of the user, subject to applicable rules on third-party rights and personal data protection.</p>',
      },
      {
        heading: 'Liability',
        body: '<p>The editor strives to provide a reliable service without guaranteeing the total absence of bugs or interruptions. The service is provided “as is”, and the user is responsible for the way they use it.</p>',
      },
    ],
  },
}

export function LegalPage({ page }) {
  const content = legalContent[page] ?? legalContent.mentions

  return (
    <main className="legal-shell">
      <header className="legal-header">
        <div>
          <p className="eyebrow">Adrafteo</p>
          <h1>{content.title}</h1>
        </div>
        <a className="button button--ghost" href="/">Home</a>
      </header>

      <article className="legal-page">
        <p className="legal-page__intro">{content.intro}</p>
        {content.blocks.map((block) => (
          <section key={block.heading} className="legal-page__section">
            <h2>{block.heading}</h2>
            <div dangerouslySetInnerHTML={{ __html: block.body }} />
          </section>
        ))}
      </article>

      <Footer />
    </main>
  )
}

export function FaqPage() {
  const { t, lp } = useSite()
  const page = t.faqPage
  const topics = [...new Set(t.faqItems.map(item => item.topic))]
  return (
    <main className="legal-shell">
      <header className="legal-header">
        <div>
          <a className="button button--ghost faq-pricing-button" href={lp('/pricing')}>{page.pricing}</a>
          <p className="eyebrow">Adrafteo</p>
          <h1>{page.title}</h1>
        </div>
        <a className="button button--ghost" href={lp('/')}>{t.ui.nav.home}</a>
      </header>

      <article className="legal-page faq-page">
        <p className="legal-page__intro">{page.intro}</p>
        {topics.map(topic => (
          <section key={topic} className="legal-page__section">
            <h2>{topic}</h2>
            <div className="faq-list">
              {t.faqItems.filter(item => item.topic === topic).map(item => (
                <details key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
        <section className="legal-page__section">
          <h2>{page.stillTitle}</h2>
          <p>{fill(page.still, {
            email: <a href="mailto:adrafteo@gmail.com">adrafteo@gmail.com</a>,
            guides: <a href={lp('/guides')}>{page.stillGuides}</a>,
            pricing: <a href={lp('/pricing')}>{page.stillPricing}</a>,
          })}</p>
        </section>
      </article>

      <Footer />
    </main>
  )
}

export function PricingPage() {
  const { t, lp } = useSite()
  const page = t.pricing
  return (
    <main className="legal-shell">
      <header className="legal-header">
        <div>
          <p className="eyebrow">Adrafteo</p>
          <h1>{page.title}</h1>
        </div>
        <a className="button button--ghost" href={lp('/')}>{t.ui.nav.home}</a>
      </header>

      <article className="legal-page pricing-page">
        <p className="legal-page__intro">{page.intro}</p>
        <h2 className="pricing-heading">{page.included}</h2>
        <div className="pricing-table-wrap">
          <table className="pricing-table">
            <thead>
              <tr>
                <th scope="col">{page.featuresColumn}</th>
                <th scope="col">
                  <span className="pricing-plan-name">{page.plan}</span>
                  <small>{page.planNote}</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {page.features.map(feature => (
                <tr key={feature}>
                  <th scope="row">{feature}</th>
                  <td aria-label={`${feature}: ${page.includedLabel}`}>
                    <span className="pricing-check" aria-hidden="true">✓</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section className="legal-page__section">
          <h2>{page.afterTitle}</h2>
          <p>{page.after}</p>
        </section>
        <section className="legal-page__section">
          <h2>{page.questionsTitle}</h2>
          <div className="faq-list">
            {t.pricingFaq.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </section>
        <a className="button button--primary" href="/app">{page.cta}</a>
      </article>

      <Footer />
    </main>
  )
}
