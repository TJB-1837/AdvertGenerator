import { createContext, Fragment, useContext } from 'react'
import { localizePath, locales } from './locales'
import { localizedPaths } from './site'

const SiteContext = createContext(null)

// Gives public pages their language, translated content (t) and a localized link builder (lp).
export function SiteProvider({ locale, path, content, children }) {
  const translated = localizedPaths.includes(path)
  const value = {
    locale,
    path,
    t: content,
    lp: target => localizePath(target, locale),
    // Same page in every language; English-only pages point to each language's home page.
    alternates: locales.map(code => ({ locale: code, href: localizePath(translated ? path : '/', code) })),
  }
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}

export function useSite() {
  const value = useContext(SiteContext)
  if (!value) throw new Error('Public pages must be rendered inside SiteProvider.')
  return value
}

// fill('Write to {email}.', { email: <a …/> }) → ['Write to ', <a …/>, '.']
export function fill(template, parts) {
  return template.split(/(\{\w+\})/).map((chunk, index) => {
    const match = chunk.match(/^\{(\w+)\}$/)
    return match ? <Fragment key={index}>{parts[match[1]]}</Fragment> : chunk
  })
}
