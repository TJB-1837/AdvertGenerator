import { useEffect, useState } from 'react'
import { getOAuthReturnError, clearOAuthReturnError } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { toUserMessage } from '../lib/errors'
import { currencyOptions } from '../lib/workspace'
import { themes } from '../lib/theme'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { ConnectedApps } from './ConnectedApps'
import { useConfirm } from './ui'

// redirectTo: where Google sign-in returns (an allowed redirect URL in Supabase); defaults to the site root.
export function AuthPanel({ onAuthenticated, onBack, redirectTo, title, subtitle }) {
  const [mode, setMode] = useState('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState(() =>
    getOAuthReturnError(typeof window === 'undefined' ? null : window.location),
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false)
  const busy = isSubmitting || isGoogleSubmitting

  useEffect(() => {
    if (getOAuthReturnError(window.location)) clearOAuthReturnError()
  }, [])

  const handleGoogleSignIn = async () => {
    if (busy) return
    setError('')
    setMessage('')
    setIsGoogleSubmitting(true)
    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectTo || new URL(import.meta.env.BASE_URL, window.location.origin).href,
        },
      })
      if (signInError) throw signInError
      // Supabase navigates to Google; the existing auth listener restores the workspace on return.
    } catch (signInError) {
      setError(signInError.message || 'Google sign-in is unavailable. Please try again.')
      setIsGoogleSubmitting(false)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    setError('')
    setMessage('')
    setIsSubmitting(true)

    const result =
      mode === 'sign-in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })

    setIsSubmitting(false)

    if (result.error) {
      setError(result.error.message)
      return
    }

    if (mode === 'sign-up') {
      if (result.data.session) onAuthenticated(result.data.session)
      else setMessage('Account created. Check your email if confirmation is enabled.')
    } else {
      onAuthenticated(result.data.session)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <img className="auth-logo" src="/logo-adrafteo-plume-blanche.png" alt="Adrafteo" width="44" height="44" />
        <h1>{title || (mode === 'sign-in' ? 'Welcome back.' : 'Create your workspace.')}</h1>
        <p className="topbar__subtitle">
          {subtitle || 'Save your templates and inventory in your personal workspace.'}
        </p>
        <button
          type="button"
          className="button auth-google"
          onClick={handleGoogleSignIn}
          disabled={busy}
          aria-busy={isGoogleSubmitting}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.3 2.98-7.36Z"
            />
            <path
              fill="#34A853"
              d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z"
            />
            <path
              fill="#FBBC05"
              d="M6.41 13.92A6 6 0 0 1 6.1 12c0-.67.11-1.32.31-1.92V7.49H3.07A10 10 0 0 0 2 12c0 1.61.39 3.14 1.07 4.51l3.34-2.59Z"
            />
            <path
              fill="#EA4335"
              d="M12 5.96c1.47 0 2.79.51 3.83 1.51l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59C7.2 7.72 9.4 5.96 12 5.96Z"
            />
          </svg>
          {isGoogleSubmitting ? 'Redirecting to Google…' : 'Continue with Google'}
        </button>
        {error ? (
          <p className="error-message" role="alert">
            {error}
          </p>
        ) : null}
        <div className="auth-divider">
          <span>or continue with email</span>
        </div>
        <form className="form" onSubmit={handleSubmit}>
          <label>
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {message ? <p className="status-message">{message}</p> : null}
          <button type="submit" className="button button--primary button--large" disabled={busy}>
            {isSubmitting ? 'Please wait...' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <p className="auth-switch">
          {mode === 'sign-in' ? 'New to Adrafteo? ' : 'Already have an account? '}
          <button type="button" disabled={busy} onClick={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>
            {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
        {onBack ? (
          <button type="button" className="button button--text" onClick={onBack} disabled={busy}>
            ← Back to the website
          </button>
        ) : null}
      </section>
    </main>
  )
}

export function AccountPanel({
  session,
  onClose,
  onDeleted,
  dateFormat,
  onDateFormatChange,
  currency,
  onCurrencyChange,
  theme,
  onThemeChange,
  fullPage = false,
}) {
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const confirm = useConfirm()

  const handlePasswordChange = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSaving(true)

    const { error: updateError } = await supabase.auth.updateUser({ password })

    setIsSaving(false)

    if (updateError) {
      setError(updateError.message)
      return
    }

    setPassword('')
    setMessage('Your password has been changed.')
  }

  const handleDeleteAccount = async () => {
    const confirmed = await confirm({
      title: 'Delete your account permanently?',
      message: `The account ${session.user.email}, all templates, items, lots and shipments will be deleted. This cannot be undone.`,
      confirmLabel: 'Delete my account',
      tone: 'danger',
    })
    if (!confirmed) return

    setError('')
    setIsSaving(true)
    const { error: deleteError } = await supabase.rpc('delete_my_account')

    if (deleteError) {
      setIsSaving(false)
      setError(toUserMessage(deleteError))
      return
    }

    await supabase.auth.signOut()
    onDeleted()
  }

  const accountContent = (
    <div className="account-panel">
      <div className="ws-page-head">
        <div>
          <h1>Account &amp; preferences</h1>
          <p>Signed in as {session.user.email}</p>
        </div>
      </div>
      {onThemeChange ? (
        <section className="account-section">
          <div>
            <h3>Appearance</h3>
            <p>Pick the colour palette of your workspace. It is saved on this device.</p>
          </div>
          <div className="theme-picker" role="group" aria-label="Colour palette">
            {themes.map((option) => (
              <button
                key={option.id}
                type="button"
                className="theme-option"
                aria-pressed={theme === option.id}
                onClick={() => onThemeChange(option.id)}
              >
                <span className="theme-option__swatches" aria-hidden="true">
                  {option.swatches.map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <section className="account-section">
        <div>
          <h3>Change password</h3>
          <p>Choose a new password for your Adrafteo account.</p>
        </div>
        <form className="form" onSubmit={handlePasswordChange}>
          <label>
            <span>New password</span>
            <input
              type="password"
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
              required
            />
          </label>
          <button type="submit" className="button button--primary" disabled={isSaving}>
            Change password
          </button>
        </form>
      </section>

      <section className="account-section">
        <div>
          <h3>Display preferences</h3>
          <p>
            Choose how dates are displayed across your workspace. Your preference is saved on this
            device.
          </p>
        </div>
        <div className="form account-preferences">
          <label>
            <span>Date format</span>
            <select value={dateFormat} onChange={(event) => onDateFormatChange(event.target.value)}>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </label>
          <label>
            <span>Currency</span>
            <select value={currency} onChange={(event) => onCurrencyChange(event.target.value)}>
              {Object.entries(currencyOptions).map(([code, option]) => (
                <option key={code} value={code}>
                  {option.symbol} {code} — {option.label}
                </option>
              ))}
            </select>
            <small>Prices are stored in EUR and converted for display and entry.</small>
          </label>
          <label>
            <span>Language</span>
            <select value="en" disabled aria-describedby="language-preference-note">
              <option value="en">English</option>
            </select>
            <small id="language-preference-note">
              More languages will be available in a future update.
            </small>
          </label>
        </div>
      </section>

      <ConnectedApps dateFormat={dateFormat} />

      <section className="account-section account-section--danger">
        <div>
          <h3>Delete account</h3>
          <p>
            This action is permanent. Your account, templates, and inventory items will be deleted
            and cannot be recovered.
          </p>
        </div>
        <button
          type="button"
          className="button button--danger"
          onClick={handleDeleteAccount}
          disabled={isSaving}
        >
          Permanently delete my account
        </button>
      </section>

      {error ? <p className="error-message">{error}</p> : null}
      {message ? <p className="status-message">{message}</p> : null}
    </div>
  )

  if (fullPage) {
    return (
      <div className="account-page">
        <header className="ws-header">
          <div className="ws-header__inner">
            <span className="ws-brand">
              <img src="/logo-adrafteo-plume-blanche.png" alt="" aria-hidden="true" />
              Adrafteo
            </span>
            <div className="ws-header__end">
              <button type="button" className="button button--ghost" onClick={onClose}>
                <Icon name="chevron" style={{ transform: 'rotate(180deg)' }} />
                Back to workspace
              </button>
            </div>
          </div>
        </header>
        <main className="ws-main">{accountContent}</main>
      </div>
    )
  }

  return (
    <Modal
      title="Account settings"
      subtitle={`Signed in as ${session.user.email}`}
      onClose={onClose}
    >
      {accountContent}
    </Modal>
  )
}
