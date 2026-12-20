import { localeInfo } from '../lib/locales'
import { useSite } from '../lib/site-context'

// Crawlable language switcher: plain links to the same page in every language.
export function LanguageMenu({ className = '' }) {
  const { locale, alternates, t } = useSite()
  return (
    <details className={`lang-menu ${className}`}>
      <summary aria-label={`${t.ui.language}: ${localeInfo[locale].name}`}>
        <span aria-hidden="true">{localeInfo[locale].short}</span>
      </summary>
      <ul>
        {alternates.map(item => (
          <li key={item.locale}>
            <a href={item.href} hrefLang={item.locale} lang={item.locale} aria-current={item.locale === locale ? 'true' : undefined}>
              {localeInfo[item.locale].name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function LanguageLinks() {
  const { locale, alternates, t } = useSite()
  return (
    <nav className="site-footer__langs" aria-label={t.ui.language}>
      {alternates.map(item => (
        <a key={item.locale} href={item.href} hrefLang={item.locale} lang={item.locale} aria-current={item.locale === locale ? 'true' : undefined}>
          {localeInfo[item.locale].name}
        </a>
      ))}
    </nav>
  )
}
