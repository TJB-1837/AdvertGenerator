import { useEffect, useState } from 'react'
import { toUserMessage } from '../lib/errors'
import { deliveryCountries } from '../lib/watch'
import { getDeviceSubscription, getPushSupport, subscribeDevice, unsubscribeDevice } from '../lib/push'
import { Icon } from './Icon'
import { useToast } from './ui'

const telegramBot = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || ''
const countryName = (() => {
  try {
    const names = new Intl.DisplayNames(['en'], { type: 'region' })
    return (code) => names.of(code) ?? code
  } catch {
    return (code) => code
  }
})()

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} aria-label={label} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch__track" aria-hidden="true" />
    </span>
  )
}

function DeliverySection({ settings, onSave }) {
  const [country, setCountry] = useState(settings?.delivery_country ?? '')
  const [postalCode, setPostalCode] = useState(settings?.delivery_postal_code ?? '')
  const [forwarder, setForwarder] = useState(Boolean(settings?.delivery_is_forwarder))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  const changed =
    country !== (settings?.delivery_country ?? '') ||
    postalCode.trim().toUpperCase() !== (settings?.delivery_postal_code ?? '') ||
    forwarder !== Boolean(settings?.delivery_is_forwarder)

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSave({ delivery_country: country || null, delivery_postal_code: country ? postalCode.trim() || null : null, delivery_is_forwarder: forwarder })
      toast('Delivery location saved')
    } catch (saveError) {
      setError(toUserMessage(saveError))
    }
    setBusy(false)
  }

  return (
    <form className="form-section form" onSubmit={submit}>
      <div className="form-section__head">
        <h3>Delivery location</h3>
        <p>Used to hide listings that do not ship there and to estimate shipping.</p>
      </div>
      <div className="form-grid">
        <label>
          <span>Country</span>
          <select value={country} onChange={(event) => setCountry(event.target.value)}>
            <option value="">Not set</option>
            {deliveryCountries.map((code) => (
              <option key={code} value={code}>
                {countryName(code)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Postal code</span>
          <input value={postalCode} onChange={(event) => setPostalCode(event.target.value)} placeholder="Example: 19720" maxLength={12} disabled={!country} />
        </label>
        <label className="watch-check span-all">
          <input type="checkbox" checked={forwarder} onChange={(event) => setForwarder(event.target.checked)} />
          <span>This is my forwarder’s address (for example MyUS)</span>
        </label>
      </div>
      <small>
        Only the country and postal code are needed, never the street. With a forwarder, the shipping cost goes to “Seller → forwarder” when you add a listing to your
        inventory; otherwise it is added to the purchase price.
      </small>
      {error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : null}
      <div className="watch-inline-actions">
        <button type="submit" className="button button--primary button--small" disabled={busy || !changed}>
          Save location
        </button>
      </div>
    </form>
  )
}

function ChannelRow({ icon, title, description, children, control }) {
  return (
    <div className="watch-channel">
      <span className="watch-channel__icon" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <div className="watch-channel__body">
        <strong>{title}</strong>
        <p>{description}</p>
        {children}
      </div>
      <div className="watch-channel__control">{control}</div>
    </div>
  )
}

function useTestButton(watch, channel) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const send = async () => {
    setBusy(true)
    try {
      await watch.sendTestNotification(channel)
      toast(channel === 'push' ? 'Test sent: it should appear in a few seconds' : 'Test sent: check Telegram')
    } catch (error) {
      toast({ message: toUserMessage(error), tone: 'error' })
    }
    setBusy(false)
  }
  return (
    <button type="button" className="button button--ghost button--small" onClick={send} disabled={busy}>
      <Icon name="message" />
      {busy ? 'Sending…' : 'Send a test notification'}
    </button>
  )
}

function PushChannel({ watch }) {
  const support = getPushSupport()
  const [deviceEndpoint, setDeviceEndpoint] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const testButton = useTestButton(watch, 'push')
  const enabled = Boolean(watch.settings?.push_enabled)
  const thisDevice = Boolean(deviceEndpoint && watch.devices.some((device) => device.endpoint === deviceEndpoint))

  useEffect(() => {
    let active = true
    getDeviceSubscription()
      .then((subscription) => active && setDeviceEndpoint(subscription?.endpoint ?? null))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const run = async (task) => {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (taskError) {
      setError(toUserMessage(taskError))
    }
    setBusy(false)
  }

  const turnOn = () =>
    run(async () => {
      const subscription = await subscribeDevice()
      await watch.savePushSubscription(subscription)
      setDeviceEndpoint(subscription.endpoint)
      if (!enabled) await watch.updateSettings({ push_enabled: true })
    })

  const removeDevice = () =>
    run(async () => {
      const endpoint = await unsubscribeDevice()
      if (endpoint) await watch.removePushSubscription(endpoint)
      setDeviceEndpoint(null)
    })

  const description =
    support === 'unsupported'
      ? 'This browser cannot receive push notifications.'
      : support === 'unconfigured'
        ? 'Push notifications are not configured on the server yet.'
        : 'A notification on this phone or computer, even when Adrafteo is closed.'

  return (
    <ChannelRow
      icon="bell"
      title="Push notifications"
      description={description}
      control={
        <Switch
          label="Push notifications"
          checked={enabled}
          disabled={busy || support !== 'ready'}
          onChange={(checked) => (checked ? turnOn() : run(() => watch.updateSettings({ push_enabled: false })))}
        />
      }
    >
      {support === 'ready' ? (
        <div className="watch-channel__details">
          <span className={thisDevice ? 'positive' : 'muted'}>
            {thisDevice ? 'On for this device' : 'Not on for this device'}
            {watch.devices.length ? ` · ${watch.devices.length} device${watch.devices.length === 1 ? '' : 's'} in total` : ''}
          </span>
          <div className="watch-channel__actions">
            {!thisDevice ? (
              <button type="button" className="button button--ghost button--small" onClick={turnOn} disabled={busy}>
                Turn on for this device
              </button>
            ) : (
              <button type="button" className="button button--text button--small" onClick={removeDevice} disabled={busy}>
                Remove this device
              </button>
            )}
            {enabled && watch.devices.length ? testButton : null}
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : null}
    </ChannelRow>
  )
}

function TelegramChannel({ watch }) {
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const testButton = useTestButton(watch, 'telegram')
  const linked = Boolean(watch.settings?.telegram_chat_id)
  const { reloadSettings } = watch

  // While the seller is in Telegram, check every few seconds whether the link worked.
  useEffect(() => {
    if (!link || linked) return undefined
    let tries = 0
    const timer = window.setInterval(() => {
      tries += 1
      if (tries > 60) window.clearInterval(timer)
      reloadSettings().catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [link, linked, reloadSettings])

  const run = async (task) => {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (taskError) {
      setError(toUserMessage(taskError))
    }
    setBusy(false)
  }

  if (!telegramBot) {
    return <ChannelRow icon="send" title="Telegram" description="Telegram is not configured on the server yet." control={<Switch label="Telegram" checked={false} disabled onChange={() => {}} />} />
  }

  return (
    <ChannelRow
      icon="send"
      title="Telegram"
      description={linked ? 'Alerts with photo arrive in your chat with the Adrafteo bot.' : 'Free messaging app. Connect it once, then alerts arrive in a chat with the Adrafteo bot.'}
      control={
        <Switch
          label="Telegram"
          checked={Boolean(watch.settings?.telegram_enabled)}
          disabled={busy || !linked}
          onChange={(checked) => run(() => watch.updateSettings({ telegram_enabled: checked }))}
        />
      }
    >
      <div className="watch-channel__details">
        {linked ? (
          <div className="watch-channel__actions">
            <span className="positive">Connected</span>
            {watch.settings?.telegram_enabled ? testButton : null}
            <button type="button" className="button button--text button--small" onClick={() => run(async () => { await watch.disconnectTelegram(); setLink('') })} disabled={busy}>
              Disconnect
            </button>
          </div>
        ) : link ? (
          <>
            <a className="button button--primary button--small" href={link} target="_blank" rel="noreferrer">
              Open Telegram and press Start
            </a>
            <small>Waiting for Telegram… This page updates by itself. The link is valid for 15 minutes.</small>
          </>
        ) : (
          <button
            type="button"
            className="button button--ghost button--small"
            disabled={busy}
            onClick={() => run(async () => setLink(`https://t.me/${telegramBot}?start=${await watch.createTelegramLink()}`))}
          >
            Connect Telegram
          </button>
        )}
      </div>
      {error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : null}
    </ChannelRow>
  )
}

export function WatchSettingsPanel({ watch, onClose }) {
  return (
    <div className="form">
      <section className="form-section">
        <div className="form-section__head">
          <h3>Notifications</h3>
          <p>Turn each channel on or off separately.</p>
        </div>
        <PushChannel watch={watch} />
        <TelegramChannel watch={watch} />
        <ChannelRow icon="mail" title="Email" description="Coming soon." control={<Switch label="Email" checked={false} disabled onChange={() => {}} />} />
      </section>
      <DeliverySection settings={watch.settings} onSave={watch.updateSettings} />
      <div className="form__actions">
        <button type="button" className="button button--primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}
