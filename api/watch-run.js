// Vercel Function called every minute by Supabase pg_cron (supabase/ebay_watch_cron.sql).
// Protected by WATCH_CRON_SECRET; does nothing for searches that are not due.
import { readWatchConfig } from '../watch/config.js'
import { handleWatchRun } from '../watch/http.js'
import { createWatchRuntime } from '../watch/runtime.js'

export default {
  fetch(request) {
    return handleWatchRun(request, { config: readWatchConfig(), createRuntime: createWatchRuntime })
  },
}
