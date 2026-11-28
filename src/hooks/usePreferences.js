import { useEffect, useState } from 'react'
import { currencyOptions, fallbackCurrencyRates, setCurrencySettings } from '../lib/workspace'

const dateFormats = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']
const defaults = { dateFormat: 'DD/MM/YYYY', currency: 'EUR', rates: fallbackCurrencyRates }
const storageKey = (name, userId) => `adrafteo.${name}.${userId}`

async function fetchLiveRates() {
  try {
    const response = await fetch('https://api.frankfurter.app/latest?from=EUR&to=GBP,USD')
    if (!response.ok) throw new Error('Currency rates unavailable')
    const data = await response.json()
    return { ...fallbackCurrencyRates, ...(data.rates ?? {}) }
  } catch {
    return fallbackCurrencyRates
  }
}

function readLockedRates(userId) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey('currencyRates', userId)) || 'null')
    if (saved && Object.keys(currencyOptions).every((code) => Number(saved[code]) > 0)) return saved
  } catch {
    // Ignore unreadable storage and fetch fresh rates.
  }
  return null
}

// Amounts are stored in EUR. The exchange rate is locked when the seller picks a
// currency, so an amount typed today still reads the same tomorrow: it changes only
// when the seller chooses a currency again.
export function usePreferences(userId) {
  const [preferences, setPreferences] = useState(defaults)

  // The money formatters read module settings while rendering: update them before React does.
  const apply = (next) => {
    setCurrencySettings(next.currency, next.rates)
    setPreferences(next)
  }

  useEffect(() => {
    if (!userId) {
      setCurrencySettings(defaults.currency, defaults.rates)
      setPreferences(defaults)
      return undefined
    }
    let active = true
    const savedDate = window.localStorage.getItem(storageKey('dateFormat', userId))
    const savedCurrency = window.localStorage.getItem(storageKey('currency', userId))
    const currency = Object.hasOwn(currencyOptions, savedCurrency ?? '') ? savedCurrency : 'EUR'
    const base = { dateFormat: dateFormats.includes(savedDate) ? savedDate : defaults.dateFormat, currency }
    const locked = readLockedRates(userId)
    if (locked || currency === 'EUR') {
      setCurrencySettings(currency, locked ?? fallbackCurrencyRates)
      setPreferences({ ...base, rates: locked ?? fallbackCurrencyRates })
    } else {
      // Accounts created before rates were locked: lock today's rate once.
      fetchLiveRates().then((rates) => {
        if (!active) return
        window.localStorage.setItem(storageKey('currencyRates', userId), JSON.stringify(rates))
        setCurrencySettings(currency, rates)
        setPreferences({ ...base, rates })
      })
    }
    return () => {
      active = false
    }
  }, [userId])

  const changeCurrency = async (currency) => {
    const rates = currency === 'EUR' ? preferences.rates : await fetchLiveRates()
    window.localStorage.setItem(storageKey('currency', userId), currency)
    window.localStorage.setItem(storageKey('currencyRates', userId), JSON.stringify(rates))
    apply({ ...preferences, currency, rates })
  }

  const changeDateFormat = (dateFormat) => {
    window.localStorage.setItem(storageKey('dateFormat', userId), dateFormat)
    setPreferences((current) => ({ ...current, dateFormat }))
  }

  return { ...preferences, changeCurrency, changeDateFormat }
}
