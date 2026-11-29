import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { getStatusLabel, statusOrder } from '../lib/statuses'

/* ---------- Toasts: short confirmations that never block the seller ---------- */

const ToastContext = createContext(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef(new Map())

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
  }, [])

  // toast('Saved') or toast({ message, tone: 'error', action: { label, onClick } })
  const toast = useCallback(
    (input) => {
      const entry = typeof input === 'string' ? { message: input } : input
      const id = Math.random().toString(36).slice(2)
      setToasts((current) => [...current.slice(-2), { tone: 'success', ...entry, id }])
      timers.current.set(id, setTimeout(() => dismiss(id), entry.action ? 7000 : 3500))
    },
    [dismiss],
  )

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((timer) => clearTimeout(timer))
  }, [])

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((entry) => (
          <div className={`toast toast--${entry.tone}`} key={entry.id}>
            <Icon name={entry.tone === 'error' ? 'alert' : 'check'} />
            <span>{entry.message}</span>
            {entry.action ? (
              <button
                type="button"
                className="toast__action"
                onClick={() => {
                  entry.action.onClick()
                  dismiss(entry.id)
                }}
              >
                {entry.action.label}
              </button>
            ) : null}
            <button type="button" className="toast__close" onClick={() => dismiss(entry.id)} aria-label="Dismiss">
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/* ---------- Confirm: a real dialog with an explicit action label ---------- */

const ConfirmContext = createContext(async () => true)
export const useConfirm = () => useContext(ConfirmContext)

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null)

  // confirm({ title, message, confirmLabel, tone: 'danger' }) resolves to true or false.
  const confirm = useCallback(
    (options) => new Promise((resolve) => setRequest({ ...options, resolve })),
    [],
  )
  const answer = (value) => {
    request?.resolve(value)
    setRequest(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request ? (
        <Modal title={request.title} subtitle={request.message} onClose={() => answer(false)} size="small">
          <div className="form__actions form__actions--plain">
            <button type="button" className="button button--ghost" onClick={() => answer(false)}>
              {request.cancelLabel || 'Cancel'}
            </button>
            <button
              type="button"
              autoFocus
              className={`button ${request.tone === 'danger' ? 'button--danger-solid' : 'button--primary'}`}
              onClick={() => answer(true)}
            >
              {request.confirmLabel || 'Confirm'}
            </button>
          </div>
        </Modal>
      ) : null}
    </ConfirmContext.Provider>
  )
}

/* ---------- Action menu: secondary actions behind a "more" button ---------- */

export function ActionMenu({ label, items, className = '', buttonClassName = 'icon-button', heading, children }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const buttonRef = useRef(null)
  const menuRef = useRef(null)
  const visibleItems = items.filter(Boolean)

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) buttonRef.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    const rect = buttonRef.current.getBoundingClientRect()
    const menuHeight = menuRef.current?.offsetHeight ?? 200
    const fitsBelow = rect.bottom + menuHeight + 8 < window.innerHeight
    setPosition({
      top: fitsBelow ? rect.bottom + 4 : Math.max(8, rect.top - menuHeight - 4),
      right: Math.max(8, window.innerWidth - rect.right),
    })
    menuRef.current?.querySelector('button:not([disabled])')?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event) => {
      if (!menuRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) close()
    }
    const onScroll = (event) => {
      if (!menuRef.current?.contains(event.target)) close()
    }
    document.addEventListener('mousedown', onPointer)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open, close])

  const onKeyDown = (event) => {
    const buttons = [...menuRef.current.querySelectorAll('button:not([disabled])')]
    const index = buttons.indexOf(document.activeElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      buttons[(index + 1) % buttons.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      buttons[(index - 1 + buttons.length) % buttons.length]?.focus()
    } else if (event.key === 'Tab') {
      close()
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`${buttonClassName} ${className}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((current) => !current)
        }}
      >
        {children ?? <Icon name="more" size={18} />}
      </button>
      {open ? (
        <div
          ref={menuRef}
          className="menu"
          role="menu"
          style={position ? { top: position.top, right: position.right } : { visibility: 'hidden' }}
          onKeyDown={onKeyDown}
          onClick={(event) => event.stopPropagation()}
        >
          {heading}
          {visibleItems.map((item, index) =>
            item === 'separator' ? (
              <hr key={`separator-${index}`} />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={item.tone === 'danger' ? 'menu__item menu__item--danger' : 'menu__item'}
                disabled={item.disabled}
                onClick={() => {
                  close(true)
                  item.onClick()
                }}
              >
                {item.icon ? <Icon name={item.icon} /> : null}
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </>
  )
}

/* ---------- Status ---------- */

export function StatusBadge({ status, children }) {
  return (
    <span className={`status-badge status-badge--${status}`}>
      <i aria-hidden="true" />
      {children ?? getStatusLabel(status)}
    </span>
  )
}

// A native select dressed as a badge: one click to move an item to its next step.
export function StatusSelect({ value, onChange, label, disabled }) {
  return (
    <span className={`status-select status-badge status-badge--${value}`}>
      <i aria-hidden="true" />
      <span aria-hidden="true">{getStatusLabel(value)}</span>
      <select
        value={value}
        aria-label={label}
        disabled={disabled}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => onChange(event.target.value)}
      >
        {statusOrder.map((status) => (
          <option key={status} value={status}>
            {getStatusLabel(status)}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={12} />
    </span>
  )
}

export function EmptyState({ icon = 'inventory', title, children, action }) {
  return (
    <section className="empty-state">
      <span className="empty-state__icon">
        <Icon name={icon} size={22} />
      </span>
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </section>
  )
}
