import { formatDate, extractVariables } from '../lib/workspace'
import { ActionMenu } from './ui'
import { Icon } from './Icon'
import { HighlightedText } from './TemplateForms'

export function TemplateCard({ template, usage = 0, dateFormat, onEdit, onGenerate, onDuplicate, onDelete }) {
  const variables = extractVariables(`${template.title ?? ''}\n${template.content}`)

  return (
    <article className="template-card">
      <div className="template-card__head">
        <div>
          <h3>{template.name}</h3>
          <p>
            {variables.length} variable{variables.length === 1 ? '' : 's'}
            {usage ? ` · used by ${usage} item${usage === 1 ? '' : 's'}` : ''} · updated{' '}
            {formatDate(template.updated_at || template.created_at, dateFormat)}
          </p>
        </div>
        <ActionMenu
          label={`More actions for ${template.name}`}
          items={[
            { label: 'Edit', icon: 'edit', onClick: () => onEdit(template) },
            { label: 'Duplicate', icon: 'duplicate', onClick: () => onDuplicate(template) },
            'separator',
            { label: 'Delete', icon: 'trash', tone: 'danger', onClick: () => onDelete(template) },
          ]}
        />
      </div>

      <div className="template-card__preview">
        {template.title ? (
          <strong>
            <HighlightedText text={template.title} />
          </strong>
        ) : null}
        <HighlightedText text={template.content} />
      </div>

      <div className="template-card__foot">
        <button type="button" className="button button--ghost button--small" onClick={() => onEdit(template)}>
          <Icon name="edit" size={14} />
          Edit
        </button>
        <button type="button" className="button button--primary button--small" onClick={() => onGenerate(template)}>
          <Icon name="sparkle" size={14} />
          Generate
        </button>
      </div>
    </article>
  )
}
