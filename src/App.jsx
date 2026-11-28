import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { toUserMessage } from './lib/errors'
import {
  extractVariables,
  variableKey,
  getGeneratorValues,
  getLotGeneratorValues,
} from './lib/workspace'
import { useInventory, toDuplicateItemDraft } from './hooks/useInventory'
import { useTemplates } from './hooks/useTemplates'
import { usePreferences } from './hooks/usePreferences'
import { useWorkspaceView } from './hooks/useWorkspaceView'
import { AccountPanel, AuthPanel } from './components/Account'
import { FeedbackPanel } from './components/FeedbackPanel'
import { Footer } from './pages/PublicPages'
import { TemplateCard } from './components/Templates'
import { Modal } from './components/Modal'
import { TemplateForm, CrossVariablesPanel, GeneratorPanel } from './components/TemplateForms'
import { InventoryForm } from './components/InventoryItemForm'
import { LotFormV2 } from './components/LotCreateForm'
import { FullLotEditor, SplitQuantityForm } from './components/InventoryQuantityForms'
import { ShipmentPage } from './pages/ShipmentPage'
import { OverviewPage } from './pages/OverviewPage'
import { InventoryPage } from './pages/InventoryPage'

const viewHeadings = {
  overview: {
    title: 'Seller Performance Overview',
    subtitle: 'A practical summary of your current stock, sales, and listing workflow.',
  },
  templates: {
    title: 'Structured Listing Templates',
    subtitle: 'Centralize your marketplace formats, dynamic SEO variables, and reusable copy.',
  },
  inventory: {
    title: 'Inventory Registry',
    subtitle: 'Track every item from purchase to sale, with your listing workflow close at hand.',
  },
}

const confirmDiscard = (dirtyRef, message = 'Leave without saving? Your unsaved changes will be lost.') =>
  !dirtyRef.current || window.confirm(message)

function useSession() {
  const [session, setSession] = useState(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setIsLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setIsLoading(false)
    })
    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  return { session, setSession, isLoading }
}

function App() {
  const { session, setSession, isLoading } = useSession()
  // Token refreshes replace the session object; data only reloads when the account changes.
  const userId = session?.user?.id ?? null
  const [error, setError] = useState('')
  const reportError = useCallback((failure) => setError(toUserMessage(failure)), [])

  const preferences = usePreferences(userId)
  const {
    templates,
    crossVariables,
    saveTemplate,
    deleteTemplate,
    duplicateTemplate,
    saveCrossVariables,
  } = useTemplates(userId, reportError)
  const inventory = useInventory(userId, reportError)
  const [activeView, setActiveView] = useWorkspaceView()

  const [templateQuery, setTemplateQuery] = useState('')
  const [editorTemplate, setEditorTemplate] = useState(null)
  const [editorDirty, setEditorDirty] = useState(false)
  const [generatorTemplate, setGeneratorTemplate] = useState(null)
  const [inventoryEditor, setInventoryEditor] = useState(null)
  const [lotEditor, setLotEditor] = useState(null)
  const [splitItem, setSplitItem] = useState(null)
  const [shipmentEditor, setShipmentEditor] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [showAccountPage, setShowAccountPage] = useState(false)
  const [showCrossVariables, setShowCrossVariables] = useState(false)
  const lotEditorDirty = useRef(false)
  const inventoryEditorDirty = useRef(false)

  const closeLotEditor = () => {
    if (confirmDiscard(lotEditorDirty, 'Leave lot editing? Your unsaved changes will be lost.')) {
      setLotEditor(null)
    }
  }

  const closeInventoryEditor = () => {
    if (confirmDiscard(inventoryEditorDirty)) setInventoryEditor(null)
  }

  const openTemplateEditor = (template) => {
    setGeneratorTemplate(null)
    setEditorDirty(false)
    setEditorTemplate(template)
  }

  const handleSaveTemplate = async (draft) => {
    if (await saveTemplate(draft)) {
      setEditorDirty(false)
      setEditorTemplate(null)
    }
  }

  const handleCloseEditor = () => {
    if (
      editorDirty &&
      !window.confirm('Are you sure you want to quit this window? Your unsaved changes will be lost.')
    ) {
      return
    }
    setEditorDirty(false)
    setEditorTemplate(null)
  }

  const handleDeleteTemplate = (template) => {
    if (window.confirm(`Delete the template "${template.name}" permanently?`)) {
      deleteTemplate(template.id)
    }
  }

  const handleSaveCrossVariables = async (rows) => {
    if (await saveCrossVariables(rows)) setShowCrossVariables(false)
  }

  const handleSaveInventoryItem = async (draft) => {
    const saved = await inventory.saveItem(draft)
    if (saved && draft.id) {
      inventoryEditorDirty.current = false
      setInventoryEditor(null)
    }
    return saved
  }

  const handleDeleteInventoryItem = (id) => {
    if (window.confirm('Delete this inventory item permanently?')) inventory.deleteItem(id)
  }

  const handleSaveInventoryLot = async (draft) => {
    if (await inventory.createLot(draft)) {
      lotEditorDirty.current = false
      setLotEditor(null)
    }
  }

  const handleUpdateInventoryLot = async (draft) => {
    await inventory.updateLot(draft)
    setLotEditor(null)
  }

  const handleSplitQuantity = async (draft) => {
    await inventory.splitItem(draft)
    setSplitItem(null)
  }

  const handleDeleteInventoryLot = (id) => {
    if (window.confirm('Delete this lot and all of its items permanently?')) inventory.deleteLot(id)
  }

  const handleSaveShipment = async (draft) => {
    if (!userId || !draft.name || !draft.allocations?.length) return false
    setError('')
    const saved = await inventory.saveShipment(draft)
    if (saved) setShipmentEditor(false)
    return saved
  }

  const handleDeleteShipment = (shipmentId) => {
    const shipment = inventory.shipments.find((entry) => entry.id === shipmentId)
    if (shipment && window.confirm(`Delete "${shipment.name}" and remove its allocated costs?`)) {
      setError('')
      inventory.deleteShipment(shipmentId)
    }
  }

  const openGenerator = (template, initialValues) => {
    setInventoryEditor(null)
    setGeneratorTemplate({ template, initialValues })
  }
  const templateVariables = (template) => extractVariables(`${template.title ?? ''}\n${template.content}`)

  if (isLoading) {
    return (
      <main className="auth-shell">
        <p>Loading your workspace...</p>
      </main>
    )
  }

  if (showAccountPage && session) {
    return (
      <AccountPanel
        session={session}
        fullPage
        dateFormat={preferences.dateFormat}
        currency={preferences.currency}
        onCurrencyChange={preferences.changeCurrency}
        onDateFormatChange={preferences.changeDateFormat}
        onClose={() => setShowAccountPage(false)}
        onDeleted={() => setShowAccountPage(false)}
      />
    )
  }

  if (!session) {
    return <AuthPanel onAuthenticated={setSession} onBack={() => window.location.assign('/')} />
  }

  if (shipmentEditor) {
    return (
      <ShipmentPage
        items={inventory.items}
        lots={inventory.lots}
        allocations={inventory.allocations}
        error={error}
        onSave={handleSaveShipment}
        onCancel={() => {
          setShipmentEditor(false)
          setError('')
        }}
      />
    )
  }

  const templateCount = templates.length
  const normalizedQuery = templateQuery.trim().toLowerCase()
  const visibleTemplates = templates.filter(
    (template) =>
      !normalizedQuery ||
      `${template.name} ${template.title ?? ''} ${template.content}`.toLowerCase().includes(normalizedQuery),
  )
  const crossVariableValues = Object.fromEntries(
    crossVariables.map((variable) => [variableKey(variable.variable_name), variable.default_value]),
  )
  const heading = viewHeadings[activeView]
  const navButton = (view, label) => (
    <button
      type="button"
      className={
        activeView === view ? 'workspace-nav__link workspace-nav__link--active' : 'workspace-nav__link'
      }
      aria-current={activeView === view ? 'page' : undefined}
      onClick={() => setActiveView(view)}
    >
      {label}
    </button>
  )

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar__brand">
          <img className="brand-mark" src="/logo-adrafteo-plume-blanche.png" alt="" aria-hidden="true" />
          <span className="topbar__brand-name">
            <strong>Adrafteo</strong>
          </span>
        </div>
        <span className="topbar__separator" aria-hidden="true">
          ●
        </span>
        <div className="topbar__identity">
          <p className="eyebrow">Workspace listing architecture</p>
          <h1>{heading.title}</h1>
          <p className="topbar__subtitle">{heading.subtitle}</p>
        </div>
        <div className="topbar__actions">
          <button type="button" className="button button--ghost" onClick={() => setShowCrossVariables(true)}>
            Cross variables
          </button>
          <a className="button button--ghost" href="/faq">FAQ</a>
          <button type="button" className="button button--ghost" onClick={() => setShowFeedback(true)}>
            Give a Feedback!
          </button>
          <button type="button" className="button button--ghost" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
          <button type="button" className="button button--ghost" onClick={() => setShowAccountPage(true)}>
            Account
          </button>
        </div>
      </header>

      <main className="content">
        {error ? (
          <p className="error-message" role="alert">
            {error}
          </p>
        ) : null}
        <nav className="workspace-nav" aria-label="Workspace sections">
          <a className="workspace-nav__link" href="/">Home</a>
          {navButton('overview', 'Overview')}
          {navButton('templates', 'Templates')}
          {navButton('inventory', 'Inventory')}
          <span className="workspace-nav__spacer" />
          <span className="workspace-nav__user">{session.user.email}</span>
        </nav>

        {activeView === 'overview' ? (
          <OverviewPage
            items={inventory.items}
            lots={inventory.lots}
            shipments={inventory.shipments}
            allocations={inventory.allocations}
            templates={templates}
            onOpenTemplates={() => setActiveView('templates')}
            onOpenInventory={() => setActiveView('inventory')}
          />
        ) : activeView === 'templates' ? (
          <>
            <section className="templates-heading">
              <div>
                <h2>Your templates</h2>
                <p>Reusable listing blueprints for every marketplace workflow.</p>
              </div>
              <input
                className="template-search"
                value={templateQuery}
                onChange={(event) => setTemplateQuery(event.target.value)}
                placeholder="Search templates, tags, keywords..."
                aria-label="Search templates"
              />
            </section>
            <section className="stats-row">
              <div className="stat-card">
                <span>Templates</span>
                <strong>{templateCount}</strong>
              </div>
              <div className="stat-card">
                <span>Workflow</span>
                <strong>Write → Fill → Copy</strong>
              </div>
              <div className="stat-card">
                <span>Storage</span>
                <strong>Cloud synced</strong>
              </div>
              <button
                type="button"
                className="button button--primary template-create-button"
                onClick={() => openTemplateEditor({ name: '', title: '', content: '' })}
              >
                + Create template
              </button>
            </section>

            {visibleTemplates.length > 0 ? (
              <section className="grid">
                {visibleTemplates.map((template) => (
                  <TemplateCard
                    key={template.id}
                    template={template}
                    onEdit={openTemplateEditor}
                    onGenerate={(selected) => {
                      setEditorTemplate(null)
                      setGeneratorTemplate(selected)
                    }}
                    onDuplicate={duplicateTemplate}
                    onDelete={handleDeleteTemplate}
                  />
                ))}
              </section>
            ) : (
              <section className="empty-state">
                <h2>{templateCount === 0 ? 'No templates yet' : 'No templates match your search'}</h2>
                <p>
                  {templateCount === 0
                    ? 'Create your first advert template and reuse it for every listing.'
                    : 'Try another keyword or clear the search field.'}
                </p>
                {templateCount === 0 ? (
                  <button
                    type="button"
                    className="button button--primary"
                    onClick={() => openTemplateEditor({ name: '', title: '', content: '' })}
                  >
                    Create your first template
                  </button>
                ) : (
                  <button type="button" className="button button--ghost" onClick={() => setTemplateQuery('')}>
                    Clear search
                  </button>
                )}
              </section>
            )}
          </>
        ) : (
          <InventoryPage
            items={inventory.items}
            lots={inventory.lots}
            templates={templates}
            shipments={inventory.shipments}
            allocations={inventory.allocations}
            dateFormat={preferences.dateFormat}
            onCreate={() => setInventoryEditor({})}
            onCreateLot={() => setLotEditor({})}
            onCreateShipment={() => {
              setError('')
              setShipmentEditor(true)
            }}
            onEdit={setInventoryEditor}
            onSplit={setSplitItem}
            onEditLot={setLotEditor}
            onDelete={handleDeleteInventoryItem}
            onDuplicate={(item) => setInventoryEditor(toDuplicateItemDraft(item))}
            onDuplicateLot={inventory.duplicateLot}
            onDeleteLot={handleDeleteInventoryLot}
            onDeleteShipment={handleDeleteShipment}
            onGenerate={(item, template) =>
              openGenerator(template, getGeneratorValues(item, templateVariables(template)))
            }
            onGenerateLot={(lot, items, template) =>
              openGenerator(template, getLotGeneratorValues(lot, items, templateVariables(template)))
            }
          />
        )}
      </main>

      {editorTemplate ? (
        <Modal
          title={editorTemplate.id ? 'Edit template' : 'Create template'}
          subtitle="Write a reusable advert with placeholders in brackets."
          onClose={handleCloseEditor}
          wide
        >
          <TemplateForm
            initialTemplate={editorTemplate}
            onSave={handleSaveTemplate}
            onCancel={handleCloseEditor}
            onDirtyChange={setEditorDirty}
          />
        </Modal>
      ) : null}

      {generatorTemplate ? (
        <GeneratorPanel
          template={generatorTemplate.template ?? generatorTemplate}
          initialValues={generatorTemplate.initialValues}
          crossVariables={crossVariableValues}
          onClose={() => setGeneratorTemplate(null)}
        />
      ) : null}

      {showCrossVariables ? (
        <CrossVariablesPanel
          variables={crossVariables}
          onSave={handleSaveCrossVariables}
          onClose={() => setShowCrossVariables(false)}
        />
      ) : null}

      {inventoryEditor ? (
        <Modal
          title={inventoryEditor.id ? 'Edit inventory item' : 'Add inventory item'}
          subtitle="Track the purchase, listing and sale details for one item."
          onClose={closeInventoryEditor}
          wide
        >
          <InventoryForm
            initialItem={inventoryEditor}
            templates={templates}
            dirtyRef={inventoryEditorDirty}
            onSave={handleSaveInventoryItem}
            onCancel={closeInventoryEditor}
          />
        </Modal>
      ) : null}

      {lotEditor ? (
        <Modal
          title={lotEditor.id ? 'Edit inventory lot' : 'Create inventory lot'}
          subtitle="Group several items while keeping their individual financial details."
          onClose={closeLotEditor}
          wide
        >
          {lotEditor.id ? (
            <FullLotEditor
              lot={lotEditor}
              allocations={inventory.allocations}
              templates={templates}
              items={inventory.items.filter((item) => item.lot_id === lotEditor.id)}
              dirtyRef={lotEditorDirty}
              onSave={handleUpdateInventoryLot}
              onCancel={closeLotEditor}
            />
          ) : (
            <LotFormV2
              templates={templates}
              onSave={handleSaveInventoryLot}
              onCancel={closeLotEditor}
              dirtyRef={lotEditorDirty}
            />
          )}
        </Modal>
      ) : null}

      {splitItem ? (
        <Modal
          title="Split quantity"
          subtitle="Separate units to keep, list or sell independently."
          onClose={() => setSplitItem(null)}
        >
          <SplitQuantityForm item={splitItem} onSave={handleSplitQuantity} onCancel={() => setSplitItem(null)} />
        </Modal>
      ) : null}
      {showFeedback ? <FeedbackPanel onClose={() => setShowFeedback(false)} /> : null}
      <Footer />
    </div>
  )
}

export default App
