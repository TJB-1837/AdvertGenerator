import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { getItemPlatforms, platformOptions } from '../lib/workspace'
import { Icon } from './Icon'

// Platforms offered in every picker: the built-in list, every platform already used
// in the inventory, and custom ones added during this session.
const PlatformsContext = createContext({ platforms: platformOptions, addPlatform: () => {} })

export function PlatformsProvider({ items = [], children }) {
  const [added, setAdded] = useState([])
  const used = useMemo(() => items.flatMap(getItemPlatforms), [items])
  const platforms = useMemo(() => uniquePlatforms([...platformOptions, ...used, ...added]), [used, added])
  const addPlatform = useCallback((name) => setAdded((current) => uniquePlatforms([...current, name])), [])
  const value = useMemo(() => ({ platforms, addPlatform }), [platforms, addPlatform])
  return <PlatformsContext.Provider value={value}>{children}</PlatformsContext.Provider>
}

// Case-insensitive de-duplication that keeps the first spelling; "Other" stays last.
export function uniquePlatforms(names) {
  const seen = new Map()
  for (const raw of names) {
    const name = String(raw ?? '').trim()
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name)
  }
  const list = [...seen.values()]
  const other = list.filter((name) => name.toLowerCase() === 'other')
  return [...list.filter((name) => name.toLowerCase() !== 'other'), ...other]
}

export function PlatformToggles({ value, onChange, legend = 'Platforms' }) {
  const { platforms, addPlatform } = useContext(PlatformsContext)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef(null)
  const choices = uniquePlatforms([...platforms, ...value])

  const toggle = (platform) =>
    onChange(value.includes(platform) ? value.filter((entry) => entry !== platform) : [...value, platform])

  const commit = () => {
    const name = draft.trim().slice(0, 40)
    setDraft('')
    setAdding(false)
    if (!name) return
    // Typing an existing platform simply selects it, whatever the case.
    const existing = choices.find((choice) => choice.toLowerCase() === name.toLowerCase())
    const platform = existing ?? name
    if (!existing) addPlatform(platform)
    if (!value.includes(platform)) onChange([...value, platform])
  }

  return (
    <fieldset className="platform-picker">
      <legend>{legend}</legend>
      <div className="platform-options">
        {choices.map((platform) => (
          <label key={platform}>
            <input type="checkbox" checked={value.includes(platform)} onChange={() => toggle(platform)} />
            <span>{platform}</span>
          </label>
        ))}
        {adding ? (
          <input
            ref={inputRef}
            className="platform-add-input"
            value={draft}
            autoFocus
            maxLength={40}
            placeholder="Platform name"
            aria-label="New platform name"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commit()
              } else if (event.key === 'Escape') {
                // Cancel the new platform without closing the dialog.
                event.preventDefault()
                event.stopPropagation()
                setDraft('')
                setAdding(false)
              }
            }}
          />
        ) : (
          <button type="button" className="platform-add" onClick={() => setAdding(true)}>
            <Icon name="plus" size={12} />
            Add
          </button>
        )}
      </div>
    </fieldset>
  )
}
