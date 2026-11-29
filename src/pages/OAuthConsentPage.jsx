import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { toUserMessage } from '../lib/errors'
import { AuthPanel } from '../components/Account'
import '../styles/workspace.css'

// What a connected assistant can and cannot do, matching the tools in mcp/server.js.
const permissions = [
  'Read your listing templates, inventory items, lots and import shipments',
  'Fill your templates to prepare ready-to-copy listings',
  'Create and edit listing templates',
  'Record listing and sale details on items (status, prices, fees, notes)',
]
const restrictions = ['Delete anything', 'Change purchase or shipment costs', 'See your password or other accounts']

function hostOf(uri) {
  try {
    return new URL(uri).host
  } catch {
    return uri
  }
}

// Supabase Auth (OAuth 2.1 server) sends the seller here with ?authorization_id=…
// when an MCP client such as Claude asks to connect to their Adrafteo account.
export function OAuthConsentPage() {
  const authorizationId = new URLSearchParams(window.location.search).get('authorization_id')
  const [session, setSession] = useState(undefined)
  const [details, setDetails] = useState(null)
  const [error, setError] = useState(authorizationId ? '' : 'This authorization link is incomplete. Start the connection again from Claude.')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next ?? null))
    return () => listener.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id
  useEffect(() => {
    if (!userId || !authorizationId) return undefined
    let active = true
    supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error: detailsError }) => {
      if (!active) return
      if (detailsError) {
        setError(toUserMessage(detailsError, 'This authorization request has expired. Start the connection again from Claude.'))
      } else if (data && !('authorization_id' in data) && data.redirect_url) {
        // Already approved earlier: return to the app straight away.
        window.location.assign(data.redirect_url)
      } else {
        setDetails(data)
      }
    })
    return () => {
      active = false
    }
  }, [userId, authorizationId])

  const decide = async (approve) => {
    setBusy(true)
    setError('')
    const method = approve ? 'approveAuthorization' : 'denyAuthorization'
    const { data, error: decisionError } = await supabase.auth.oauth[method](authorizationId, { skipBrowserRedirect: true })
    if (decisionError || !data?.redirect_url) {
      setBusy(false)
      setError(toUserMessage(decisionError, 'The decision could not be saved. Please try again.'))
      return
    }
    window.location.assign(data.redirect_url)
  }

  if (session === null && authorizationId) {
    return (
      <div className="ws">
      <AuthPanel
        title="Sign in to connect."
        subtitle="An app is asking to access your Adrafteo workspace. Sign in first; you will choose whether to allow it next."
        redirectTo={window.location.href}
        onAuthenticated={setSession}
        onBack={() => window.location.assign('/')}
      />
      </div>
    )
  }

  const clientName = details?.client?.name || 'An application'
  return (
    <div className="ws">
    <main className="auth-shell">
      <section className="auth-panel oauth-consent">
        <p className="eyebrow">Adrafteo connector</p>
        {error ? (
          <>
            <h1>Connection not available</h1>
            <p className="error-message" role="alert">
              {error}
            </p>
            <a className="button button--ghost" href="/app">Open your workspace</a>
          </>
        ) : !details ? (
          <p>Loading the authorization request…</p>
        ) : (
          <>
            <h1>Allow {clientName} to access your workspace?</h1>
            <p className="topbar__subtitle">
              Signed in as <strong>{session?.user?.email}</strong>. You will be sent back to{' '}
              <strong>{hostOf(details.redirect_uri)}</strong>.
            </p>
            <div className="oauth-consent__lists">
              <div>
                <h2>It will be able to</h2>
                <ul>
                  {permissions.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h2>It will not be able to</h2>
                <ul>
                  {restrictions.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="oauth-consent__note">
              You can disconnect it at any time from <strong>Account → Connected apps</strong>.
            </p>
            <div className="form__actions">
              <button type="button" className="button button--ghost" onClick={() => decide(false)} disabled={busy}>
                Deny
              </button>
              <button type="button" className="button button--primary" onClick={() => decide(true)} disabled={busy}>
                Allow access
              </button>
            </div>
            <button
              type="button"
              className="button button--text"
              onClick={() => supabase.auth.signOut()}
              disabled={busy}
            >
              Not you? Use another account
            </button>
          </>
        )}
      </section>
    </main>
    </div>
  )
}
