import { renderToString } from 'react-dom/server'
import { PublicSite } from './pages/PublicSite'
import { splitLocale } from './lib/locales'
import en from './content/en.js'
import fr from './content/fr.js'
import es from './content/es.js'
import de from './content/de.js'
import it from './content/it.js'

const contents = { en, fr, es, de, it }

export function render(path) {
  return renderToString(<PublicSite path={path} content={contents[splitLocale(path).locale]} />)
}
