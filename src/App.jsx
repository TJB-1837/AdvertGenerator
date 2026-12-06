import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { toUserMessage } from './lib/errors'
import { extractVariables, variableKey, getGeneratorValues, getLotGeneratorValues, getItemProfit, formatMoney, countUnits } from './lib/workspace'
import { getStatusLabel } from './lib/statuses'
import { useTheme } from './lib/theme'
import { useInventory, toDuplicateItemDraft } from './hooks/useInventory'
import { useTemplates } from './hooks/useTemplates'
import { usePreferences } from './hooks/usePreferences'
import { useWorkspaceView } from './hooks/useWorkspaceView'
import { useWatch } from './hooks/useWatch'
import { AccountPanel, AuthPanel } from './components/Account'
import { FeedbackPanel } from './components/FeedbackPanel'
import { Modal } from './components/Modal'
import { Icon } from './components/Icon'
import { ActionMenu, ConfirmProvider, ToastProvider, useConfirm, useToast } from './components/ui'
import { TemplateForm, CrossVariablesPanel, GeneratorPanel } from './components/TemplateForms'
import { InventoryForm, QuickSaleForm } from './components/InventoryItemForm'
import { PlatformsProvider } from './components/PlatformToggles'
import { LotFormV2 } from './components/LotCreateForm'
import { FullLotEditor, SplitQuantityForm } from './components/InventoryQuantityForms'
import { ShipmentPage } from './pages/ShipmentPage'
import { OverviewPage } from './pages/OverviewPage'
import { InventoryPage } from './pages/InventoryPage'
import { TemplatesPage } from './pages/TemplatesPage'
import { WatchPage } from './pages/WatchPage'
import { WatchSearchForm } from './components/WatchSearchForm'
import { WatchSettingsPanel } from './components/WatchSettingsPanel'
import { toWatchInventoryDraft } from './lib/watch'
import { todayIso } from './lib/statuses'
import './styles/workspace.css'

const discardMessage = {
  title: 'Discard your changes?',
  message: 'What you changed in this form will be lost.',
  confirmLabel: 'Discard changes',
  cancelLabel: 'Keep editing',
  tone: 'danger',
}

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
  const [theme, setTheme] = useTheme()

  return (
    <div className="ws">
      <ConfirmProvider>
        <ToastProvider>
          {isLoading ? (
            <main className="auth-shell">
              <p className="muted">Loading your workspace…</p>
            </main>
          ) : session ? (
            <Workspace session={session} theme={theme} onThemeChange={setTheme} />
          ) : (
            <AuthPanel onAuthenticated={setSession} onBack={() => window.location.assign('/')} />
          )}
        </ToastProvider>
      </ConfirmProvider>
    </div>
  )
}

const navItems = [
  { view: 'overview', label: 'Overview', icon: 'overview' },
  { view: 'inventory', label: 'Inventory', icon: 'inventory' },
  { view: 'templates', label: 'Templates', icon: 'templates' },
  { view: 'watch', label: 'Watch', icon: 'watch' },
]

function Workspace({ session, theme, onThemeChange }) {
  // Token refreshes replace the session object; data only reloads when the account changes.
  const userId = session.user.id
  const email = session.user.email ?? ''
  const toast = useToast()
  const confirm = useConfirm()
  const [error, setError] = useState('')
  const reportError = useCallback((failure) => setError(toUserMessage(failure)), [])

  const preferences = usePreferences(userId)
  const { templates, crossVariables, saveTemplate, deleteTemplate, duplicateTemplate, saveCrossVariables } =
    useTemplates(userId, reportError)
  const inventory = useInventory(userId, reportError)
  const watch = useWatch(userId)
  const [activeView, setActiveView] = useWorkspaceView()
  const [inventoryFilter, setInventoryFilter] = useState('all')

  const [editorTemplate, setEditorTemplate] = useState(null)
  const [generator, setGenerator] = useState(null)
  const [inventoryEditor, setInventoryEditor] = useState(null)
  // Detected eBay listing being added to the inventory, marked "added" once saved.
  const [inventorySource, setInventorySource] = useState(null)
  const [watchSearchEditor, setWatchSearchEditor] = useState(null)
  const [showWatchSettings, setShowWatchSettings] = useState(false)
  const [saleItem, setSaleItem] = useState(null)
  const [lotEditor, setLotEditor] = useState(null)
  const [splitItem, setSplitItem] = useState(null)
  const [shipmentEditor, setShipmentEditor] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [showAccountPage, setShowAccountPage] = useState(false)
  const [showCrossVariables, setShowCrossVariables] = useState(false)
  const templateEditorDirty = useRef(false)
  const lotEditorDirty = useRef(false)
  const inventoryEditorDirty = useRef(false)
  const watchSearchDirty = useRef(false)
  const setTemplateDirty = useCallback((dirty) => {
    templateEditorDirty.current = dirty
  }, [])

  const closeIfClean = async (dirtyRef, close) => {
    if (!dirtyRef.current || (await confirm(discardMessage))) {
      dirtyRef.current = false
      close()
    }
  }

  const openInventory = (filter = 'all') => {
    setInventoryFilter(filter)
    setActiveView('inventory')
  }

  /* ---------- Templates ---------- */

  const handleSaveTemplate = async (draft) => {
    if (await saveTemplate(draft)) {
      templateEditorDirty.current = false
      setEditorTemplate(null)
      toast(draft.id ? 'Template saved' : `Template “${draft.name.trim()}” created`)
    }
  }

  const handleDeleteTemplate = async (template) => {
    const confirmed = await confirm({
      title: 'Delete this template?',
      message: `“${template.name}” will be deleted. Items that use it keep their data.`,
      confirmLabel: 'Delete template',
      tone: 'danger',
    })
    if (confirmed && (await deleteTemplate(template.id))) toast('Template deleted')
  }

  const handleDuplicateTemplate = async (template) => {
    if (await duplicateTemplate(template)) toast(`“${template.name} (copy)” created`)
  }

  const handleSaveCrossVariables = async (rows) => {
    if (await saveCrossVariables(rows)) {
      setShowCrossVariables(false)
      toast('Shared variables saved')
    }
  }

  // Stable between renders: the generator resets its fields when these values change.
  const crossVariableValues = useMemo(
    () => Object.fromEntries(crossVariables.map((variable) => [variableKey(variable.variable_name), variable.default_value])),
    [crossVariables],
  )
  const templateVariables = (template) => extractVariables(`${template.title ?? ''}\n${template.content}`)

  /* ---------- Inventory ---------- */

  const closeInventoryEditor = () => {
    setInventoryEditor(null)
    setInventorySource(null)
  }

  const handleSaveInventoryItem = async (draft, { keepOpen = false } = {}) => {
    const saved = await inventory.saveItem(draft)
    if (!saved) return saved
    if (inventorySource && !draft.id) {
      try {
        await watch.setItemStatus([inventorySource.id], 'added', saved.id)
      } catch (failure) {
        reportError(failure)
      }
      setInventorySource(null)
    }
    if (draft.id) toast('Changes saved')
    else toast(keepOpen ? `“${draft.name}” added — ready for the next one` : `“${draft.name}” added`)
    if (!keepOpen) {
      inventoryEditorDirty.current = false
      closeInventoryEditor()
    }
    return saved
  }

  const handleStatusChange = async (item, status) => {
    if (status === item.status) return
    if (status === 'sold') {
      setSaleItem(item)
      return
    }
    if (await inventory.saveItem({ ...item, status })) {
      toast({
        message: `“${item.name}” moved to ${getStatusLabel(status)}`,
        action: { label: 'Undo', onClick: () => inventory.saveItem({ ...item, status: item.status }) },
      })
    }
  }

  const handleQuickSale = async (draft) => {
    if (await inventory.saveItem(draft)) {
      setSaleItem(null)
      toast(`“${draft.name}” sold · ${formatMoney(getItemProfit(draft))} profit`)
    }
  }

  const handleDeleteInventoryItem = async (item) => {
    const confirmed = await confirm({
      title: 'Delete this item?',
      message: `“${item.name}” and its sale details will be permanently deleted.`,
      confirmLabel: 'Delete item',
      tone: 'danger',
    })
    if (confirmed && (await inventory.deleteItem(item.id))) toast('Item deleted')
  }

  const handleSaveInventoryLot = async (draft) => {
    if (await inventory.createLot(draft)) {
      lotEditorDirty.current = false
      setLotEditor(null)
      toast(`Lot “${draft.name}” created`)
    }
  }

  const handleUpdateInventoryLot = async (draft) => {
    await inventory.updateLot(draft)
    lotEditorDirty.current = false
    setLotEditor(null)
    toast('Lot saved and costs recalculated')
  }

  const handleDuplicateLot = async (lot, items) => {
    if (await inventory.duplicateLot(lot, items)) toast(`“${lot.name} (copy)” created`)
  }

  const handleSplitQuantity = async (draft) => {
    await inventory.splitItem(draft)
    setSplitItem(null)
    toast('Quantity split into two rows')
  }

  const handleDeleteInventoryLot = async (lot) => {
    const confirmed = await confirm({
      title: 'Delete this lot?',
      message: `“${lot.name}” and all of its items will be permanently deleted.`,
      confirmLabel: 'Delete lot',
      tone: 'danger',
    })
    if (confirmed && (await inventory.deleteLot(lot.id))) toast('Lot deleted')
  }

  const handleSaveShipment = async (draft) => {
    if (!draft.name || !draft.allocations?.length) return false
    setError('')
    const travelling = new Set(draft.allocations.map((allocation) => allocation.item_id))
    const wasInTransit = inventory.items.filter((item) => travelling.has(item.id) && item.status === 'in_transit')
    const snapshot = await inventory.saveShipment(draft)
    if (!snapshot) return false
    const arrived = wasInTransit.filter((item) =>
      snapshot.items?.some((saved) => saved.id === item.id && saved.status === 'in_stock'),
    )
    setShipmentEditor(false)
    toast(
      arrived.length
        ? `Shipment saved · ${countUnits(arrived)} unit${countUnits(arrived) === 1 ? '' : 's'} moved from In transit to In stock`
        : 'Shipment saved and costs allocated',
    )
    return true
  }

  const handleDeleteShipment = async (shipmentId) => {
    const shipment = inventory.shipments.find((entry) => entry.id === shipmentId)
    if (!shipment) return
    const confirmed = await confirm({
      title: 'Delete this shipment?',
      message: `“${shipment.name}” will be deleted and its costs removed from the items.`,
      confirmLabel: 'Delete shipment',
      tone: 'danger',
    })
    if (confirmed) {
      setError('')
      if (await inventory.deleteShipment(shipmentId)) toast('Shipment deleted')
    }
  }

  /* ---------- eBay Watch ---------- */

  const handleSaveWatchSearch = async (payload, id) => {
    await watch.saveSearch(payload, id)
    watchSearchDirty.current = false
    setWatchSearchEditor(null)
    toast(id ? 'Search saved' : `Watching “${payload.name}” — first check within a minute`)
    watch.refreshStatus().catch(() => {})
  }

  const handleDeleteWatchSearch = async (search) => {
    const confirmed = await confirm({
      title: 'Delete this search?',
      message: `“${search.name}” and the listings it found will be deleted. Items already added to your inventory stay.`,
      confirmLabel: 'Delete search',
      tone: 'danger',
    })
    if (!confirmed) return
    try {
      await watch.deleteSearch(search.id)
      toast('Search deleted')
    } catch (failure) {
      reportError(failure)
    }
  }

  const handleToggleWatchSearch = async (search, isActive, notify = search.notify) => {
    try {
      await watch.saveSearch({ is_active: isActive, notify }, search.id)
      if (isActive !== search.is_active) toast(isActive ? `“${search.name}” resumed — first check within a minute` : `“${search.name}” paused`)
      else toast(notify ? 'Notifications turned on' : 'Notifications muted for this search')
      watch.refreshStatus().catch(() => {})
    } catch (failure) {
      toast({ message: toUserMessage(failure), tone: 'error' })
    }
  }

  const setWatchItemsStatus = async (items, status, message) => {
    const ids = items.map((item) => item.id)
    const previous = items[0]?.status ?? 'new'
    try {
      await watch.setItemStatus(ids, status)
      toast({ message, action: { label: 'Undo', onClick: () => watch.setItemStatus(ids, previous).catch(reportError) } })
    } catch (failure) {
      reportError(failure)
    }
  }

  const openInventoryFromWatch = (item, rates) => {
    setInventoryEditor(toWatchInventoryDraft(item, { isForwarder: Boolean(watch.settings?.delivery_is_forwarder), rates, today: todayIso() }))
    setInventorySource(item)
  }

  const openGenerator = (template, initialValues, context) => {
    setInventoryEditor(null)
    setEditorTemplate(null)
    setGenerator({ template, initialValues, context })
  }

  const markGeneratedItemListed = async () => {
    const item = inventory.items.find((entry) => entry.id === generator?.context?.id)
    if (!item) return false
    const saved = await inventory.saveItem({ ...item, status: 'listed' })
    if (saved) toast(`“${item.name}” moved to Listed`)
    return Boolean(saved)
  }

  if (showAccountPage) {
    return (
      <AccountPanel
        session={session}
        fullPage
        dateFormat={preferences.dateFormat}
        currency={preferences.currency}
        theme={theme}
        onThemeChange={onThemeChange}
        onCurrencyChange={preferences.changeCurrency}
        onDateFormatChange={preferences.changeDateFormat}
        onClose={() => setShowAccountPage(false)}
        onDeleted={() => setShowAccountPage(false)}
      />
    )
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

  const toListCount = countUnits(inventory.items.filter((item) => item.status === 'to_list'))
  const nav = navItems.map((entry) => (
    <button
      key={entry.view}
      type="button"
      className="ws-nav__link"
      aria-current={activeView === entry.view ? 'page' : undefined}
      onClick={() => (entry.view === 'inventory' ? openInventory(inventoryFilter) : setActiveView(entry.view))}
    >
      <Icon name={entry.icon} />
      {entry.label}
      {entry.view === 'inventory' && toListCount ? (
        <span className="ws-nav__count" title={`${toListCount} to list`}>
          {toListCount}
        </span>
      ) : null}
      {entry.view === 'watch' && watch.newCount ? (
        <span className="ws-nav__count" title={`${watch.newCount} new eBay listing${watch.newCount === 1 ? '' : 's'}`}>
          {watch.newCount}
        </span>
      ) : null}
    </button>
  ))

  return (
    <PlatformsProvider items={inventory.items}>
    <div className="app-shell">
      <header className="ws-header">
        <div className="ws-header__inner">
          <a className="ws-brand" href="/app" onClick={(event) => { event.preventDefault(); setActiveView('overview') }}>
            <img src="/logo-adrafteo-plume-blanche.png" alt="" aria-hidden="true" />
            Adrafteo
          </a>
          <nav className="ws-nav" aria-label="Workspace sections">
            {nav}
          </nav>
          <div className="ws-header__end">
            <a className="icon-button" href="/faq" target="_blank" rel="noreferrer" aria-label="Help and FAQ (opens a new tab)" title="Help & FAQ">
              <Icon name="help" size={18} />
            </a>
            <button type="button" className="icon-button" onClick={() => setShowFeedback(true)} aria-label="Send feedback" title="Send feedback">
              <Icon name="message" size={18} />
            </button>
            <ActionMenu
              label="Account menu"
              buttonClassName="ws-account-button"
              heading={
                <div className="ws-account-menu__who">
                  Signed in as
                  <strong>{email}</strong>
                </div>
              }
              items={[
                { label: 'Account & preferences', icon: 'user', onClick: () => setShowAccountPage(true) },
                { label: 'Shared variables', icon: 'variable', onClick: () => setShowCrossVariables(true) },
                { label: 'Back to the website', icon: 'home', onClick: () => window.location.assign('/') },
                'separator',
                { label: 'Sign out', icon: 'logout', onClick: () => supabase.auth.signOut() },
              ]}
            >
              <span className="ws-avatar" aria-hidden="true">
                {email.slice(0, 1) || '?'}
              </span>
              <span className="ws-account-button__email">{email}</span>
              <Icon name="chevronDown" size={14} />
            </ActionMenu>
          </div>
        </div>
      </header>

      <main className="ws-main" id="main">
        {error ? (
          <div className="ws-banner">
            <p className="error-message" role="alert">
              {error}
            </p>
            <button type="button" className="icon-button" onClick={() => setError('')} aria-label="Dismiss error">
              <Icon name="x" />
            </button>
          </div>
        ) : null}

        {activeView === 'overview' ? (
          <OverviewPage
            items={inventory.items}
            lots={inventory.lots}
            shipments={inventory.shipments}
            allocations={inventory.allocations}
            dateFormat={preferences.dateFormat}
            onOpenInventory={openInventory}
            onCreate={() => setInventoryEditor({})}
          />
        ) : activeView === 'watch' ? (
          <WatchPage
            watch={watch}
            onCreate={() => setWatchSearchEditor({})}
            onEdit={setWatchSearchEditor}
            onDelete={handleDeleteWatchSearch}
            onToggle={handleToggleWatchSearch}
            onOpenSettings={() => setShowWatchSettings(true)}
            onAddToInventory={openInventoryFromWatch}
            onIgnore={(item) => setWatchItemsStatus([item], 'ignored', 'Listing ignored')}
            onRestore={(item) => setWatchItemsStatus([item], 'new', 'Listing restored')}
            onIgnoreAll={(items) => setWatchItemsStatus(items, 'ignored', `${items.length} listings ignored`)}
          />
        ) : activeView === 'templates' ? (
          <TemplatesPage
            templates={templates}
            items={inventory.items}
            lots={inventory.lots}
            crossVariableCount={crossVariables.length}
            dateFormat={preferences.dateFormat}
            onCreate={() => setEditorTemplate({ name: '', title: '', content: '' })}
            onEdit={setEditorTemplate}
            onGenerate={(template) => openGenerator(template)}
            onDuplicate={handleDuplicateTemplate}
            onDelete={handleDeleteTemplate}
            onOpenCrossVariables={() => setShowCrossVariables(true)}
          />
        ) : (
          <InventoryPage
            items={inventory.items}
            lots={inventory.lots}
            templates={templates}
            shipments={inventory.shipments}
            allocations={inventory.allocations}
            dateFormat={preferences.dateFormat}
            filter={inventoryFilter}
            onFilterChange={setInventoryFilter}
            onCreate={() => setInventoryEditor({})}
            onCreateLot={() => setLotEditor({})}
            onCreateShipment={() => {
              setError('')
              setShipmentEditor(true)
            }}
            onEdit={setInventoryEditor}
            onStatusChange={handleStatusChange}
            onMarkSold={setSaleItem}
            onSplit={setSplitItem}
            onEditLot={setLotEditor}
            onDelete={handleDeleteInventoryItem}
            onDuplicate={(item) => setInventoryEditor(toDuplicateItemDraft(item))}
            onDuplicateLot={handleDuplicateLot}
            onDeleteLot={handleDeleteInventoryLot}
            onDeleteShipment={handleDeleteShipment}
            onGenerate={(item, template) =>
              openGenerator(template, getGeneratorValues(item, templateVariables(template)), {
                kind: 'item',
                id: item.id,
                name: item.name,
                status: item.status,
              })
            }
            onGenerateLot={(lot, items, template) =>
              openGenerator(template, getLotGeneratorValues(lot, items, templateVariables(template)), {
                kind: 'lot',
                id: lot.id,
                name: lot.name,
                status: lot.status,
              })
            }
          />
        )}
      </main>

      <nav className="ws-tabbar" aria-label="Workspace sections (mobile)">
        {nav}
      </nav>

      <footer className="ws-footer">
        <a href="/faq">FAQ</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/legal">Legal notice</a>
      </footer>

      {editorTemplate ? (
        <Modal
          title={editorTemplate.id ? 'Edit template' : 'New template'}
          subtitle="Write the listing once. Words in [brackets] become fields you fill for each item."
          onClose={() => closeIfClean(templateEditorDirty, () => setEditorTemplate(null))}
          wide
        >
          <TemplateForm
            initialTemplate={editorTemplate}
            crossVariables={crossVariables}
            onSave={handleSaveTemplate}
            onCancel={() => closeIfClean(templateEditorDirty, () => setEditorTemplate(null))}
            onDirtyChange={setTemplateDirty}
          />
        </Modal>
      ) : null}

      {generator ? (
        <GeneratorPanel
          template={generator.template}
          initialValues={generator.initialValues}
          crossVariables={crossVariableValues}
          context={generator.context}
          onMarkListed={generator.context?.kind === 'item' ? markGeneratedItemListed : undefined}
          onClose={() => setGenerator(null)}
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
          title={inventoryEditor.id ? 'Edit item' : 'Add item'}
          subtitle={
            inventoryEditor.id
              ? inventoryEditor.name
              : inventorySource
                ? 'Prefilled from the eBay listing and converted to euros. Check the price and shipping before saving.'
                : 'Only the name and purchase price are required.'
          }
          onClose={() => closeIfClean(inventoryEditorDirty, closeInventoryEditor)}
          wide
        >
          <InventoryForm
            initialItem={inventoryEditor}
            templates={templates}
            dirtyRef={inventoryEditorDirty}
            onSave={handleSaveInventoryItem}
            onCancel={() => closeIfClean(inventoryEditorDirty, closeInventoryEditor)}
          />
        </Modal>
      ) : null}

      {watchSearchEditor ? (
        <Modal
          title={watchSearchEditor.id ? 'Edit search' : 'New eBay search'}
          subtitle="Adrafteo checks eBay.com for new listings and alerts you."
          onClose={() => closeIfClean(watchSearchDirty, () => setWatchSearchEditor(null))}
          wide
        >
          <WatchSearchForm
            initialSearch={watchSearchEditor}
            limits={watch.status}
            dirtyRef={watchSearchDirty}
            onSave={handleSaveWatchSearch}
            onCancel={() => closeIfClean(watchSearchDirty, () => setWatchSearchEditor(null))}
          />
        </Modal>
      ) : null}

      {showWatchSettings ? (
        <Modal title="Watch settings" subtitle="How you are alerted, and where your purchases are delivered." onClose={() => setShowWatchSettings(false)} wide>
          <WatchSettingsPanel watch={watch} onClose={() => setShowWatchSettings(false)} />
        </Modal>
      ) : null}

      {saleItem ? (
        <Modal title="Mark as sold" subtitle={saleItem.name} onClose={() => setSaleItem(null)}>
          <QuickSaleForm item={saleItem} onSave={handleQuickSale} onCancel={() => setSaleItem(null)} />
        </Modal>
      ) : null}

      {lotEditor ? (
        <Modal
          title={lotEditor.id ? 'Edit lot' : 'Add lot'}
          subtitle="A lot groups items bought together. Shipping is shared between them by quantity."
          onClose={() => closeIfClean(lotEditorDirty, () => setLotEditor(null))}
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
              onCancel={() => closeIfClean(lotEditorDirty, () => setLotEditor(null))}
            />
          ) : (
            <LotFormV2
              templates={templates}
              onSave={handleSaveInventoryLot}
              onCancel={() => closeIfClean(lotEditorDirty, () => setLotEditor(null))}
              dirtyRef={lotEditorDirty}
            />
          )}
        </Modal>
      ) : null}

      {splitItem ? (
        <Modal title="Split quantity" subtitle="Separate some units to keep, list or sell them on their own." onClose={() => setSplitItem(null)}>
          <SplitQuantityForm item={splitItem} onSave={handleSplitQuantity} onCancel={() => setSplitItem(null)} />
        </Modal>
      ) : null}

      {showFeedback ? <FeedbackPanel onClose={() => setShowFeedback(false)} /> : null}
    </div>
    </PlatformsProvider>
  )
}

export default App
