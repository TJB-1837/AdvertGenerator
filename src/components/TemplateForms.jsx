import { useEffect, useMemo, useRef, useState } from 'react'
import { extractVariables, getInitialVariableValue, generateAdvertText, variableKey } from '../lib/workspace'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { useConfirm } from './ui'

// Variables that Generate fills from the inventory item or lot (see getGeneratorValues).
const itemVariables = ['item', 'itemname', 'product', 'name', 'condition', 'type', 'platform']
const lotVariables = ['lot', 'lotname', 'items', 'itemlist', 'contents', 'products', 'price', 'lotprice']
const suggestedVariables = [
  { name: 'Item', hint: 'item name' },
  { name: 'Condition', hint: 'item condition' },
  { name: 'Type', hint: 'item type' },
  { name: 'Platform', hint: 'item platforms' },
  { name: 'Items', hint: 'list of a lot’s items' },
]
const ebayTitleLimit = 80

export function variableSource(name, sharedValues = {}) {
  const key = variableKey(name)
  if (itemVariables.includes(key)) return { kind: 'auto', label: 'Filled from the item' }
  if (lotVariables.includes(key)) return { kind: 'auto', label: 'Filled from the lot' }
  const shared = sharedValues[key] ?? sharedValues[name]
  if (shared) return { kind: 'shared', label: `Shared: ${shared.split('\n')[0]}` }
  return { kind: 'manual', label: 'You fill it in' }
}

// Renders template text with [Variables] highlighted. With values, filled ones show their value.
export function HighlightedText({ text, values }) {
  const parts = String(text ?? '').split(/(\[[^[\]]+\])/g)
  return parts.map((part, index) => {
    const match = /^\[([^[\]]+)\]$/.exec(part)
    if (!match) return part
    const name = match[1].trim()
    if (!values) return <span className="var" key={index}>{part}</span>
    const value = values[name]?.trim()
    return value ? value : <span className="var var--missing" key={index}>{name}</span>
  })
}

export function TemplateForm({ initialTemplate, crossVariables = [], onSave, onCancel, onDirtyChange }) {
  const [name, setName] = useState(initialTemplate?.name ?? '')
  const [title, setTitle] = useState(initialTemplate?.title ?? '')
  const [content, setContent] = useState(initialTemplate?.content ?? '')
  const [busy, setBusy] = useState(false)
  const titleRef = useRef(null)
  const contentRef = useRef(null)
  const lastField = useRef('content')

  const variables = useMemo(() => extractVariables(`${title}\n${content}`), [title, content])
  const sharedValues = useMemo(
    () => Object.fromEntries(crossVariables.map((variable) => [variableKey(variable.variable_name), variable.default_value])),
    [crossVariables],
  )

  useEffect(() => {
    onDirtyChange(
      name !== (initialTemplate?.name ?? '') ||
        title !== (initialTemplate?.title ?? '') ||
        content !== (initialTemplate?.content ?? ''),
    )
  }, [content, initialTemplate, name, onDirtyChange, title])

  // Inserts [Name] where the cursor was in the title or the text.
  const insertVariable = (variable) => {
    const isTitle = lastField.current === 'title'
    const field = isTitle ? titleRef.current : contentRef.current
    const current = isTitle ? title : content
    const start = field?.selectionStart ?? current.length
    const end = field?.selectionEnd ?? current.length
    const token = `[${variable}]`
    const next = `${current.slice(0, start)}${token}${current.slice(end)}`
    ;(isTitle ? setTitle : setContent)(next)
    requestAnimationFrame(() => {
      field?.focus()
      field?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const insertable = [
    ...crossVariables.map((variable) => ({ name: variable.variable_name, hint: 'shared value' })),
    ...suggestedVariables,
  ].filter((entry, index, all) => all.findIndex((other) => variableKey(other.name) === variableKey(entry.name)) === index)

  return (
    <form
      className="template-editor"
      onSubmit={async (event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        await onSave({ ...initialTemplate, name, title, content })
        setBusy(false)
      }}
    >
      <div className="template-editor__main form">
        <label>
          <span>Template name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Example: Sneakers — Vinted" required />
          <small>Only you see this name.</small>
        </label>

        <label>
          <span className="label-row">
            <span>Listing title</span>
            <span className={title.length > ebayTitleLimit ? 'counter counter--over' : 'counter'} title="eBay titles are limited to 80 characters">
              {title.length} characters
            </span>
          </span>
          <input
            ref={titleRef}
            value={title}
            onFocus={() => (lastField.current = 'title')}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="[Brand] [Model] - Size [Size]"
            required
          />
        </label>

        <label>
          <span>Description</span>
          <textarea
            ref={contentRef}
            value={content}
            onFocus={() => (lastField.current = 'content')}
            onChange={(event) => setContent(event.target.value)}
            placeholder={'Write your advert once. Put what changes in brackets:\n[Brand] [Model] in [Condition] condition, size [Size].'}
            rows={13}
            required
          />
        </label>
      </div>

      <aside className="template-editor__side">
        <div className="side-box">
          <h4>Variables in this template</h4>
          {variables.length > 0 ? (
            <ul className="var-list">
              {variables.map((variable) => {
                const source = variableSource(variable, sharedValues)
                return (
                  <li key={variable}>
                    <span className="var">{variable}</span>
                    <span className={`var-source var-source--${source.kind}`}>{source.label}</span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p>Write a word in square brackets, like [Size], to create a field you fill in when generating.</p>
          )}
        </div>
        <div className="side-box">
          <h4>Insert a variable</h4>
          <div className="chip-list">
            {insertable.map((entry) => (
              <button key={entry.name} type="button" className="chip" title={entry.hint} onClick={() => insertVariable(entry.name)}>
                <Icon name="plus" size={12} />
                {entry.name}
              </button>
            ))}
          </div>
          <p style={{ marginTop: 10 }}>Item variables fill themselves when you generate from the inventory.</p>
        </div>
      </aside>

      <div className="form__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {initialTemplate?.id ? 'Save template' : 'Create template'}
        </button>
      </div>
    </form>
  )
}

export function CrossVariablesPanel({ variables, onSave, onClose }) {
  const [rows, setRows] = useState(() => variables.map((variable) => ({ ...variable })))
  const confirm = useConfirm()
  const initial = useRef(JSON.stringify(rows))

  const updateRow = (index, field, value) =>
    setRows((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)))

  const close = async () => {
    if (
      JSON.stringify(rows) === initial.current ||
      (await confirm({ title: 'Discard your changes?', message: 'Your edits to shared variables will be lost.', confirmLabel: 'Discard', tone: 'danger' }))
    )
      onClose()
  }

  return (
    <Modal
      title="Shared variables"
      subtitle="Values you use in many templates, like your city or shipping method. They prefill every listing."
      onClose={close}
      wide
    >
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          onSave(
            rows
              .filter((row) => row.variable_name.trim())
              .map((row) => ({ ...row, variable_name: row.variable_name.trim().replace(/^\[|\]$/g, '') })),
          )
        }}
      >
        {rows.length > 0 ? (
          <div className="cross-variable-list">
            {rows.map((row, index) => (
              <div className="cross-variable-row" key={row.id ?? `new-${index}`}>
                <label>
                  <span>Variable</span>
                  <input
                    value={row.variable_name}
                    onChange={(event) => updateRow(index, 'variable_name', event.target.value)}
                    placeholder="City"
                    autoFocus={!row.id && index === rows.length - 1}
                  />
                  <small>Used as [{row.variable_name.trim() || 'City'}]</small>
                </label>
                <label>
                  <span>Value</span>
                  <textarea
                    value={row.default_value}
                    onChange={(event) => updateRow(index, 'default_value', event.target.value)}
                    placeholder="Lyon"
                    rows={1}
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${row.variable_name || 'this variable'}`}
                  onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                >
                  <Icon name="trash" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="section-hint">No shared variables yet. Add one for details you repeat in every listing.</p>
        )}

        <div>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => setRows((current) => [...current, { variable_name: '', default_value: '' }])}
          >
            <Icon name="plus" />
            Add a variable
          </button>
        </div>

        <div className="form__actions">
          <button type="button" className="button button--ghost" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="button button--primary">
            Save shared variables
          </button>
        </div>
      </form>
    </Modal>
  )
}

const emptyVariableValues = Object.freeze({})
const multiline = (name, value) => /item|list|description|measure|detail|content|product/i.test(name) || String(value ?? '').includes('\n')

function CopyButton({ label, text, copied, onCopy, primary = false }) {
  return (
    <button
      type="button"
      className={`button button--small ${primary ? 'button--primary' : 'button--ghost'} ${copied ? 'copied' : ''}`}
      onClick={() => onCopy(text)}
      disabled={!text.trim()}
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} />
      {copied ? 'Copied' : label}
    </button>
  )
}

export function GeneratorPanel({
  template,
  initialValues = emptyVariableValues,
  crossVariables = emptyVariableValues,
  context,
  onMarkListed,
  onClose,
}) {
  const confirm = useConfirm()
  const variables = useMemo(
    () => extractVariables(`${template.title ?? ''}\n${template.content}`),
    [template.title, template.content],
  )
  const startValues = useMemo(
    () => Object.fromEntries(variables.map((variable) => [variable, getInitialVariableValue(variable, initialValues, crossVariables)])),
    [variables, initialValues, crossVariables],
  )
  const [values, setValues] = useState(startValues)
  const [copied, setCopied] = useState('')
  const [copyError, setCopyError] = useState('')
  const [marking, setMarking] = useState(false)

  // Only another template or item starts a fresh form. Re-renders of the workspace
  // (token refresh when you come back to the tab, saved data) keep what was typed.
  const formKey = `${template.id}:${context?.id ?? ''}`
  const lastFormKey = useRef(formKey)
  useEffect(() => {
    if (lastFormKey.current === formKey) return
    lastFormKey.current = formKey
    setValues(startValues)
    setCopied('')
  }, [formKey, startValues])

  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(''), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const generatedTitle = generateAdvertText(template.title ?? '', values)
  const generatedDescription = generateAdvertText(template.content, values)
  const generatedText = `${generatedTitle}${generatedTitle && generatedDescription ? '\n\n' : ''}${generatedDescription}`
  const missing = variables.filter((variable) => !values[variable]?.trim())

  const sourceOf = (variable) => {
    if (initialValues[variable]?.trim()) return context?.kind === 'lot' ? 'from the lot' : 'from the item'
    if ((crossVariables[variableKey(variable)] ?? crossVariables[variable])?.trim()) return 'shared value'
    return ''
  }

  const copy = (key) => async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setCopyError('')
    } catch {
      setCopyError('Copy failed. Select the text and copy it manually.')
    }
  }

  const handleClose = async () => {
    const edited = variables.some((variable) => (values[variable] ?? '') !== (startValues[variable] ?? ''))
    if (
      !edited ||
      (await confirm({ title: 'Close the generator?', message: 'The values you typed will be lost.', confirmLabel: 'Close', tone: 'danger' }))
    )
      onClose()
  }

  const canMarkListed = Boolean(context && onMarkListed && ['in_stock', 'to_list', 'in_transit'].includes(context.status))

  return (
    <Modal
      title={context ? `Listing for ${context.name}` : `Generate: ${template.name}`}
      subtitle={context ? `Template “${template.name}” · fill the gaps, then copy into the marketplace.` : 'Fill in the variables, then copy into the marketplace.'}
      onClose={handleClose}
      wide
    >
      <div className="generator">
        <section className="generator__fields form" aria-label="Variables">
          {variables.length > 0 ? (
            <p className={`generator__status ${missing.length ? 'generator__status--todo' : 'generator__status--done'}`}>
              <Icon name={missing.length ? 'alert' : 'check'} />
              {missing.length
                ? `${missing.length} of ${variables.length} variables to fill`
                : 'All variables filled — ready to copy'}
            </p>
          ) : (
            <p className="generator__status generator__status--done">
              <Icon name="check" />
              No variables: this template is ready to copy.
            </p>
          )}
          {variables.map((variable, index) => {
            const value = values[variable] ?? ''
            const source = sourceOf(variable)
            const props = {
              value,
              autoFocus: index === variables.findIndex((name) => !startValues[name]?.trim()),
              onChange: (event) => setValues((current) => ({ ...current, [variable]: event.target.value })),
              placeholder: variable,
            }
            return (
              <label key={variable} className={value.trim() ? '' : 'field--missing'}>
                <span className="label-row">
                  <span>{variable}</span>
                  {source ? <span className="field__source">{source}</span> : null}
                </span>
                {multiline(variable, value) ? <textarea rows={4} {...props} /> : <input {...props} />}
              </label>
            )
          })}
        </section>

        <section className="generator__preview" aria-label="Generated listing">
          <div className="copy-block">
            <div className="copy-block__head">
              <span>
                Title
                <span className={generatedTitle.length > ebayTitleLimit ? 'counter counter--over' : 'counter'} title="eBay titles are limited to 80 characters">
                  {generatedTitle.length}
                </span>
              </span>
              <CopyButton label="Copy title" text={generatedTitle} copied={copied === 'title'} onCopy={copy('title')} />
            </div>
            <div className="copy-block__text copy-block__text--title" aria-label="Generated listing title">
              <HighlightedText text={template.title ?? ''} values={values} />
            </div>
          </div>
          <div className="copy-block">
            <div className="copy-block__head">
              <span>Description</span>
              <CopyButton label="Copy description" text={generatedDescription} copied={copied === 'description'} onCopy={copy('description')} />
            </div>
            <div className="copy-block__text" aria-label="Generated listing description">
              <HighlightedText text={template.content} values={values} />
            </div>
          </div>
          <div className="form__actions form__actions--plain" style={{ position: 'static', margin: 0, padding: 0 }}>
            {copyError ? <p className="error-message">{copyError}</p> : null}
            <CopyButton label="Copy title + description" text={generatedText} copied={copied === 'all'} onCopy={copy('all')} primary />
          </div>
          {canMarkListed ? (
            <div className="generator__next">
              <p>Posted it on the marketplace?</p>
              <button
                type="button"
                className="button button--ghost button--small"
                disabled={marking}
                onClick={async () => {
                  setMarking(true)
                  // Done with this listing: close straight away, the toast confirms it.
                  if (await onMarkListed()) onClose()
                  else setMarking(false)
                }}
              >
                <Icon name="check" size={14} />
                {marking ? 'Saving…' : 'Mark as listed and close'}
              </button>
            </div>
          ) : null}
        </section>
      </div>
    </Modal>
  )
}
