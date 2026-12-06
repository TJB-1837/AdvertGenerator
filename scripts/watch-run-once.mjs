// Runs one eBay Watch cycle from your machine, with the variables of .env:
//   node --env-file=.env scripts/watch-run-once.mjs
// Same code as the Vercel job: it calls eBay and may send real notifications.
import { assertConfig, readWatchConfig } from '../watch/config.js'
import { runWatchCycle } from '../watch/job.js'
import { createWatchRuntime } from '../watch/runtime.js'

const config = readWatchConfig()
assertConfig(config, 'supabase', 'ebay')
const runtime = createWatchRuntime(config)
console.log(`Notification channels configured: ${runtime.notifiers.map((notifier) => notifier.id).join(', ') || 'none'}`)
const summary = await runWatchCycle(runtime)
process.exitCode = summary.failed ? 1 : 0
