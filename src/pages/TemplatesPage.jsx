import { useState } from 'react'
import { TemplateCard } from '../components/Templates'
import { EmptyState } from '../components/ui'
import { Icon } from '../components/Icon'

export function TemplatesPage({
  templates,
  items,
  lots,
  crossVariableCount,
  dateFormat,
  onCreate,
  onEdit,
  onGenerate,
  onDuplicate,
  onDelete,
  onOpenCrossVariables,
}) {
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLowerCase()
  const visibleTemplates = templates.filter(
    (template) =>
      !normalizedQuery ||
      `${template.name} ${template.title ?? ''} ${template.content}`.toLowerCase().includes(normalizedQuery),
  )
  const usage = (template) =>
    items.filter((item) => item.template_id === template.id).length +
    lots.filter((lot) => lot.template_id === template.id).length

  return (
    <section>
      <div className="ws-page-head">
        <div>
          <h1>Templates</h1>
          <p>Write a listing once with [Variables], then generate a ready-to-copy advert for each item.</p>
        </div>
        <div className="ws-page-head__actions">
          <button type="button" className="button button--ghost" onClick={onOpenCrossVariables}>
            <Icon name="variable" />
            Shared variables{crossVariableCount ? ` (${crossVariableCount})` : ''}
          </button>
          <button type="button" className="button button--primary" onClick={onCreate}>
            <Icon name="plus" />
            New template
          </button>
        </div>
      </div>

      {templates.length > 0 ? (
        <div className="toolbar">
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search templates…"
              aria-label="Search templates"
            />
          </label>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            {visibleTemplates.length} of {templates.length}
          </span>
        </div>
      ) : null}

      {visibleTemplates.length > 0 ? (
        <div className="template-grid">
          {visibleTemplates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              usage={usage(template)}
              dateFormat={dateFormat}
              onEdit={onEdit}
              onGenerate={onGenerate}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
            />
          ))}
          {!normalizedQuery ? (
            <button type="button" className="template-card template-card--new" onClick={onCreate}>
              <Icon name="plus" size={22} />
              New template
            </button>
          ) : null}
        </div>
      ) : templates.length === 0 ? (
        <EmptyState
          icon="templates"
          title="No templates yet"
          action={
            <button type="button" className="button button--primary" onClick={onCreate}>
              <Icon name="plus" />
              Create your first template
            </button>
          }
        >
          A template is a listing you write once. Words in brackets, like [Size], become fields you fill for each item.
        </EmptyState>
      ) : (
        <EmptyState
          icon="search"
          title="No templates match your search"
          action={
            <button type="button" className="button button--ghost" onClick={() => setQuery('')}>
              Clear search
            </button>
          }
        >
          Try another keyword.
        </EmptyState>
      )}
    </section>
  )
}
