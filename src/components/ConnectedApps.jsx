import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { toUserMessage } from '../lib/errors'
import { formatDate } from '../lib/workspace'
import { useConfirm } from './ui'

// AI assistants (such as Claude) the seller authorised through the Adrafteo connector.
export function ConnectedApps({ dateFormat }) {
  const [grants, setGrants] = useState(null)
  const [error, setError] = useState('')
  const [revoking, setRevoking] = useState('')
  const confirm = useConfirm()

  useEffect(() => {
    let active = true
    supabase.auth.oauth
      .listGrants()
      .then(({ data, error: listError }) => {
        if (!active) return
        if (listError) {
          // The OAuth server may not be enabled on this Supabase project yet.
          setGrants([])
          return
        }
        setGrants(data ?? [])
      })
      .catch(() => active && setGrants([]))
    return () => {
      active = false
    }
  }, [])

  const revoke = async (grant) => {
    const confirmed = await confirm({
      title: `Disconnect ${grant.client.name || 'this app'}?`,
      message: 'It will immediately lose access to your Adrafteo data. You can connect it again later.',
      confirmLabel: 'Disconnect',
      tone: 'danger',
    })
    if (!confirmed) return
    setError('')
    setRevoking(grant.client.id)
    const { error: revokeError } = await supabase.auth.oauth.revokeGrant({ clientId: grant.client.id })
    setRevoking('')
    if (revokeError) {
      setError(toUserMessage(revokeError))
      return
    }
    setGrants((current) => current.filter((entry) => entry.client.id !== grant.client.id))
  }

  return (
    <section className="account-section">
      <div>
        <h3>Connected apps</h3>
        <p>
          AI assistants you allowed to use your templates and inventory. To connect Claude, add a custom connector with the
          URL <code>https://adrafteo.com/mcp</code>.
        </p>
      </div>
      <div className="connected-apps">
        {grants === null ? <p>Loading connected apps…</p> : null}
        {grants?.length === 0 ? <p>No app is connected to your account.</p> : null}
        {grants?.map((grant) => (
          <div className="connected-apps__row" key={grant.client.id}>
            <div>
              <strong>{grant.client.name || 'Unnamed app'}</strong>
              <small>Connected {formatDate(grant.granted_at, dateFormat)}</small>
            </div>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => revoke(grant)}
              disabled={revoking === grant.client.id}
            >
              Disconnect
            </button>
          </div>
        ))}
        {error ? (
          <p className="error-message" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  )
}
