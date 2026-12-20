// Public site languages. English lives at the root; the others under /fr, /es, /de and /it.
export const locales = ['en', 'fr', 'es', 'de', 'it']
export const defaultLocale = 'en'

export const localeInfo = {
  en: { name: 'English', short: 'EN', ogLocale: 'en_US', language: 'English' },
  fr: { name: 'Français', short: 'FR', ogLocale: 'fr_FR', language: 'French' },
  es: { name: 'Español', short: 'ES', ogLocale: 'es_ES', language: 'Spanish' },
  de: { name: 'Deutsch', short: 'DE', ogLocale: 'de_DE', language: 'German' },
  it: { name: 'Italiano', short: 'IT', ogLocale: 'it_IT', language: 'Italian' },
}

const prefixed = new RegExp(`^/(${locales.filter(locale => locale !== defaultLocale).join('|')})(/.*)?$`)

// '/fr/faq' → { locale: 'fr', path: '/faq' }; '/faq' → { locale: 'en', path: '/faq' }.
export function splitLocale(pathname) {
  const match = pathname.match(prefixed)
  return match ? { locale: match[1], path: match[2] || '/' } : { locale: defaultLocale, path: pathname }
}

// ('/faq', 'fr') → '/fr/faq'; ('/', 'fr') → '/fr'; English paths are unchanged.
export function localizePath(path, locale) {
  if (locale === defaultLocale) return path
  return path === '/' ? `/${locale}` : `/${locale}${path}`
}
