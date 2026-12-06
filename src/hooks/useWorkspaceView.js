import { useEffect, useState } from 'react'

export const workspaceViews = ['overview', 'templates', 'inventory', 'watch']

function readView() {
  const view = new URLSearchParams(window.location.search).get('view')
  return workspaceViews.includes(view) ? view : 'overview'
}

// The active section lives in the URL (/app?view=inventory) so reloads, bookmarks
// and the browser's back button keep the seller where they were.
export function useWorkspaceView() {
  const [view, setView] = useState(readView)

  useEffect(() => {
    const handlePopState = () => setView(readView())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigate = (nextView) => {
    if (nextView === view) return
    const url = new URL(window.location.href)
    if (nextView === 'overview') url.searchParams.delete('view')
    else url.searchParams.set('view', nextView)
    window.history.pushState(window.history.state, '', url.href)
    setView(nextView)
  }

  return [view, navigate]
}
