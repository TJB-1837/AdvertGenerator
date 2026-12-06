// Server-side configuration for eBay Watch. Every secret comes from environment
// variables (Vercel project settings, or .env locally): see .env.example.
import { timingSafeEqual } from 'node:crypto'

const trimSlash = (value) => String(value || '').replace(/\/+$/, '')
const integer = (value, fallback) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function readWatchConfig(env = process.env) {
  return {
    supabaseUrl: trimSlash(env.SUPABASE_URL || env.VITE_SUPABASE_URL),
    supabaseAnonKey: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '',
    supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
    appUrl: trimSlash(env.ADRAFTEO_PUBLIC_URL) || 'https://adrafteo.com',
    cronSecret: env.WATCH_CRON_SECRET || env.CRON_SECRET || '',
    ebay: {
      clientId: env.EBAY_CLIENT_ID || '',
      clientSecret: env.EBAY_CLIENT_SECRET || '',
      marketplaceId: env.EBAY_MARKETPLACE_ID || 'EBAY_US',
      dailyBudget: integer(env.EBAY_DAILY_CALL_BUDGET, 4500),
      deletionVerificationToken: env.EBAY_DELETION_VERIFICATION_TOKEN || '',
      deletionEndpointUrl: env.EBAY_DELETION_ENDPOINT_URL || '',
    },
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN || '',
      webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || '',
    },
    push: {
      publicKey: env.WEB_PUSH_PUBLIC_KEY || env.VITE_WEB_PUSH_PUBLIC_KEY || '',
      privateKey: env.WEB_PUSH_PRIVATE_KEY || '',
      subject: env.WEB_PUSH_SUBJECT || '',
    },
    job: {
      claimLimit: integer(env.WATCH_CLAIM_LIMIT, 20),
      concurrency: integer(env.WATCH_CONCURRENCY, 3),
      maxPages: 3,
      leaseSeconds: 300,
      timeBudgetMs: integer(env.WATCH_TIME_BUDGET_MS, 40000),
      maxNotificationsPerSearch: 5,
      maxNotifyAttempts: 5,
    },
  }
}

const requirements = {
  supabase: [['supabaseUrl', 'SUPABASE_URL'], ['supabaseServiceRoleKey', 'SUPABASE_SERVICE_ROLE_KEY']],
  auth: [['supabaseUrl', 'SUPABASE_URL'], ['supabaseAnonKey', 'SUPABASE_ANON_KEY']],
  cron: [['cronSecret', 'WATCH_CRON_SECRET']],
  ebay: [['ebay.clientId', 'EBAY_CLIENT_ID'], ['ebay.clientSecret', 'EBAY_CLIENT_SECRET']],
  telegramWebhook: [['telegram.botToken', 'TELEGRAM_BOT_TOKEN'], ['telegram.webhookSecret', 'TELEGRAM_WEBHOOK_SECRET']],
  ebayDeletion: [['ebay.deletionVerificationToken', 'EBAY_DELETION_VERIFICATION_TOKEN'], ['ebay.deletionEndpointUrl', 'EBAY_DELETION_ENDPOINT_URL']],
}

// Throws one message naming every missing variable for the given features.
export function assertConfig(config, ...features) {
  const missing = features
    .flatMap((feature) => requirements[feature])
    .filter(([path]) => !path.split('.').reduce((value, key) => value?.[key], config))
    .map(([, name]) => name)
  if (missing.length) throw new Error(`Missing environment variables: ${[...new Set(missing)].join(', ')}`)
}

export function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''))
  const right = Buffer.from(String(b ?? ''))
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right)
}

// Supabase pg_cron (and Vercel Cron, if used later) send "Authorization: Bearer <secret>".
export function isAuthorizedCron(request, secret) {
  const header = request.headers.get('authorization') || ''
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim()
  return Boolean(secret) && safeEqual(token, secret)
}
