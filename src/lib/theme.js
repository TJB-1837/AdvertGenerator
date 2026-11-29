import { useEffect, useState } from 'react'

// Colour palettes for the workspace. The tokens live in src/styles/workspace.css.
export const themes = [
  { id: 'atelier', label: 'Atelier', description: 'Warm paper and Adrafteo red', swatches: ['#f6f3ef', '#ffffff', '#b0413e', '#1f2330'] },
  { id: 'ardoise', label: 'Ardoise', description: 'Cool slate with a deep blue accent', swatches: ['#f3f5f8', '#ffffff', '#2c5b94', '#141a26'] },
  { id: 'sauge', label: 'Sauge', description: 'Soft sage with a forest green accent', swatches: ['#f2f4ef', '#ffffff', '#2f6b4f', '#1c2420'] },
  { id: 'nuit', label: 'Nuit', description: 'Dark mode, easy on the eyes at night', swatches: ['#14161b', '#1d2027', '#e0625c', '#eceef3'] },
]

const storageKey = 'adrafteo.theme'
const isTheme = (id) => themes.some((theme) => theme.id === id)

export function readTheme() {
  try {
    const saved = window.localStorage.getItem(storageKey)
    return isTheme(saved) ? saved : 'atelier'
  } catch {
    return 'atelier'
  }
}

// Applies the palette to <html> while the workspace is open; public pages keep the brand look.
export function useTheme() {
  const [theme, setTheme] = useState(readTheme)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    return () => {
      delete root.dataset.theme
    }
  }, [theme])

  const changeTheme = (next) => {
    if (!isTheme(next)) return
    setTheme(next)
    try {
      window.localStorage.setItem(storageKey, next)
    } catch {
      // Private browsing: the choice still applies until the tab closes.
    }
  }

  return [theme, changeTheme]
}
