// Vercel Function behind the "Send a test notification" buttons of the Watch page.
import { readWatchConfig } from '../watch/config.js'
import { handleTestNotification } from '../watch/http.js'
import { createWatchRuntime } from '../watch/runtime.js'

export default {
  fetch(request) {
    const config = readWatchConfig()
    if (!config.supabaseServiceRoleKey) return handleTestNotification(request, { config, repo: null, notifiers: [] })
    const { repo, notifiers } = createWatchRuntime(config)
    return handleTestNotification(request, { config, repo, notifiers })
  },
}
