import { pathToFileURL } from 'node:url'
const { PGlite } = await import(
  process.env.ADRAFTEO_PGLITE_MODULE
    ? pathToFileURL(process.env.ADRAFTEO_PGLITE_MODULE).href
    : '@electric-sql/pglite'
)
import fs from 'node:fs'
import assert from 'node:assert/strict'

const userA = '00000000-0000-0000-0000-00000000000a'
const userB = '00000000-0000-0000-0000-00000000000b'
const db = new PGlite()

// Supabase grants every table to the API roles by default; the migration narrows that.
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.templates(id uuid primary key);
create table public.inventory_items(id uuid primary key, user_id uuid not null);
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated;
grant all on all tables in schema public to anon, authenticated, service_role;
insert into auth.users values ('${userA}'), ('${userB}');
insert into public.inventory_items values ('30000000-0000-0000-0000-000000000001', '${userA}'), ('30000000-0000-0000-0000-000000000002', '${userB}');`)

const sql = fs.readFileSync(new URL('../supabase/ebay_watch.sql', import.meta.url), 'utf8')
await db.exec(sql)
await db.exec(sql)
console.log('PASS: migration applies twice')

const asUser = (id) => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`)
const asService = () => db.exec(`reset role; set role service_role; select set_config('request.jwt.claim.sub', '', false);`)
const one = async (query, params) => (await db.query(query, params)).rows[0]
const rejects = async (query, pattern, label) => {
  await assert.rejects(db.query(query), pattern, label)
}

/* ---------- Searches: ownership, normalisation, protected fields, limits ---------- */

await asUser(userA)
const created = await one(`insert into public.watch_searches(user_id, name, keywords, excluded_words, min_price, max_price)
  values ($1, ' Halo ', '  halo   mega  ', array['Box', ' box ', '', 'Lot'], 10, 100) returning *`, [userA])
assert.equal(created.name, 'Halo')
assert.equal(created.keywords, 'halo mega')
assert.deepEqual(created.excluded_words, ['box', 'lot'])
assert.equal(created.baseline_at, null)
console.log('PASS: searches are normalised on insert')

await rejects(`insert into public.watch_searches(user_id, name, keywords) values ('${userB}', 'x', 'halo')`, /row-level security/, 'cannot create for another user')
await rejects(`update public.watch_searches set baseline_at = now() where id = '${created.id}'`, /permission denied/, 'baseline is server-managed')
await rejects(`insert into public.watch_searches(user_id, name, keywords, next_check_at) values ('${userA}', 'x', 'halo', now())`, /permission denied/, 'schedule is server-managed')
await rejects(`insert into public.watch_searches(user_id, name, keywords, min_price, max_price) values ('${userA}', 'x', 'halo', 50, 10)`, /watch_searches_price_range/, 'price range is checked')
console.log('PASS: sellers cannot create for others or touch server-managed fields')

await db.query(`insert into public.watch_searches(user_id, name, keywords) values ($1, 'Two', 'halo infinite'), ($1, 'Three', 'master chief')`, [userA])
await rejects(`insert into public.watch_searches(user_id, name, keywords) values ('${userA}', 'Four', 'spartan')`, /up to 3 searches/, 'active search limit')
const paused = await one(`insert into public.watch_searches(user_id, name, keywords, is_active) values ($1, 'Paused', 'spartan', false) returning id`, [userA])
await rejects(`update public.watch_searches set is_active = true where id = '${paused.id}'`, /up to 3 searches/, 'reactivation respects the limit')
console.log('PASS: the active-search limit applies on insert and reactivation')

await asUser(userB)
assert.equal((await db.query('select * from public.watch_searches')).rows.length, 0)
assert.equal((await db.query(`update public.watch_searches set name = 'stolen' where id = '${created.id}' returning id`)).rows.length, 0)
console.log('PASS: another seller cannot read or change these searches')

await asService()
await db.query(`insert into public.watch_user_limits values ($1, 3, 10)`, [userB])
await asUser(userB)
await rejects(`insert into public.watch_searches(user_id, name, keywords, check_interval_minutes) values ('${userB}', 'Fast', 'halo', 3)`, /every 10 minutes/, 'plan minimum interval')
const searchB = await one(`insert into public.watch_searches(user_id, name, keywords, min_price, max_price, check_interval_minutes)
  values ($1, 'Same as A', 'Halo  Mega', 10, 100, 10) returning *`, [userB])
console.log('PASS: per-user limits come from watch_user_limits')

/* ---------- Claiming due searches ---------- */

await asUser(userA)
await rejects(`select public.claim_due_watch_searches(10, 300)`, /permission denied/, 'sellers cannot run the job')

await asService()
// Only A's "Halo" search is due; B's identical search is claimed with it.
await db.query(`update public.watch_searches set next_check_at = now() + interval '1 hour'`)
await db.query(`update public.watch_searches set next_check_at = now() - interval '1 minute' where id = $1`, [created.id])
const claimed = (await db.query(`select public.claim_due_watch_searches(10, 300) as row`)).rows.map((entry) => entry.row)
assert.deepEqual(claimed.map((row) => row.id).sort(), [created.id, searchB.id].sort())
assert.equal(new Set(claimed.map((row) => row.fingerprint)).size, 1)
assert.deepEqual(claimed[0].delivery, { country: null, postal_code: null, is_forwarder: false })
assert.equal((await db.query(`select public.claim_due_watch_searches(10, 300)`)).rows.length, 0)
console.log('PASS: due searches are leased once, with identical searches from other sellers')

assert.equal(Number((await one(`select public.watch_planned_daily_calls() as calls`)).calls), 480 + 480 + 480)
console.log('PASS: planned calls count one call per identical search group')

assert.equal((await one(`select public.record_ebay_calls(2) as total`)).total, 2)
assert.equal((await one(`select public.record_ebay_calls(1) as total`)).total, 3)
console.log('PASS: the daily eBay call counter is atomic')

/* ---------- Inserting listings: deduplication and stale runs ---------- */

const listing = (id) => ({ ebay_item_id: id, title: `Halo ${id}`, price: 25, currency: 'USD', item_url: `https://www.ebay.com/itm/${id}`, buying_options: ['FIXED_PRICE'], listed_at: new Date().toISOString() })
const insert = (searchId, watchSince, status, items) =>
  db.query(`select * from public.insert_watch_items($1, $2, $3, $4::jsonb)`, [searchId, watchSince, status, JSON.stringify(items)])

let inserted = await insert(created.id, created.watch_since, 'baseline', [listing('1'), listing('2')])
assert.equal(inserted.rows.length, 2)
assert.ok(inserted.rows.every((row) => row.status === 'baseline' && row.notified_at && row.user_id === userA))
inserted = await insert(created.id, created.watch_since, 'new', [listing('2'), listing('3')])
assert.deepEqual(inserted.rows.map((row) => row.ebay_item_id), ['3'])
assert.equal(inserted.rows[0].notified_at, null)
assert.deepEqual(inserted.rows[0].buying_options, ['FIXED_PRICE'])
console.log('PASS: only listings never seen by the search are returned as new')

inserted = await insert(searchB.id, searchB.watch_since, 'new', [listing('3')])
assert.equal(inserted.rows.length, 1, 'the same listing is new for another search')
inserted = await insert(created.id, '2000-01-01T00:00:00Z', 'new', [listing('4')])
assert.equal(inserted.rows.length, 0, 'a run started before a criteria change inserts nothing')
console.log('PASS: deduplication is per search, and stale runs are discarded')

/* ---------- Criteria changes restart the silent first check ---------- */

await db.query(`update public.watch_searches set baseline_at = now(), last_error = 'old', consecutive_failures = 2 where id = $1`, [created.id])
await asUser(userA)
await db.query(`update public.watch_searches set name = 'Renamed' where id = $1`, [created.id])
let row = await one(`select * from public.watch_searches where id = $1`, [created.id])
assert.ok(row.baseline_at, 'renaming keeps the baseline')
await db.query(`update public.watch_searches set keywords = 'halo mega construx' where id = $1`, [created.id])
row = await one(`select * from public.watch_searches where id = $1`, [created.id])
assert.equal(row.baseline_at, null)
assert.equal(row.last_error, null)
assert.equal(row.consecutive_failures, 0)
assert.ok(new Date(row.watch_since) > new Date(created.watch_since))
await asService()
await db.query(`update public.watch_searches set baseline_at = now() where id = $1`, [created.id])
await asUser(userA)
await db.query(`update public.watch_searches set title_must_match = false where id = $1`, [created.id])
assert.equal((await one(`select baseline_at from public.watch_searches where id = $1`, [created.id])).baseline_at, null, 'loosening the title rule is a criteria change')
console.log('PASS: changing keywords restarts the silent first check')

/* ---------- Feed actions ---------- */

const item = await one(`select id from public.watch_items where search_id = $1 and ebay_item_id = '3'`, [created.id])
await db.query(`update public.watch_items set status = 'added', inventory_item_id = '30000000-0000-0000-0000-000000000001' where id = $1`, [item.id])
await rejects(`update public.watch_items set title = 'x' where id = '${item.id}'`, /permission denied/, 'listing data is read-only')
await rejects(`update public.watch_items set inventory_item_id = '30000000-0000-0000-0000-000000000002' where id = '${item.id}'`, /does not exist/, 'cannot link another seller item')
await asUser(userB)
assert.equal((await db.query(`select * from public.watch_items where search_id = $1`, [created.id])).rows.length, 0)
console.log('PASS: sellers change only the status of their own listings')

await asService()
await db.query(`select public.finish_watch_notifications(array[$1]::uuid[], array[]::uuid[])`, [item.id])
assert.ok((await one(`select notified_at from public.watch_items where id = $1`, [item.id])).notified_at)

/* ---------- Settings, Telegram linking and push subscriptions ---------- */

await asUser(userA)
const settings = await one(`select (public.ensure_watch_settings()).*`)
assert.equal(settings.user_id, userA)
await db.query(`update public.watch_settings set delivery_country = 'US', delivery_postal_code = ' 19720 ', telegram_enabled = true where user_id = $1`, [userA])
row = await one(`select * from public.watch_settings where user_id = $1`, [userA])
assert.equal(row.delivery_postal_code, '19720')
assert.equal(row.telegram_enabled, false, 'Telegram needs a linked chat')
await rejects(`update public.watch_settings set telegram_chat_id = '123' where user_id = '${userA}'`, /permission denied/, 'chat id is server-managed')
await rejects(`update public.watch_settings set email_enabled = true where user_id = '${userA}'`, /permission denied/, 'email is not available yet')

const code = (await one(`select public.create_telegram_link_code() as code`)).code
assert.match(code, /^[0-9a-f]{32}$/)
await asService()
assert.equal((await one(`select public.link_telegram_chat('wrong', '42') as user_id`)).user_id, null)
assert.equal((await one(`select public.link_telegram_chat($1, '42') as user_id`, [code])).user_id, userA)
assert.equal((await one(`select public.link_telegram_chat($1, '42') as user_id`, [code])).user_id, null, 'codes are single use')
row = await one(`select * from public.watch_settings where user_id = $1`, [userA])
assert.equal(row.telegram_chat_id, '42')
assert.equal(row.telegram_enabled, true)
console.log('PASS: Telegram links through a single-use code')

await asUser(userA)
await db.query(`select public.save_push_subscription('https://push.example/abc', 'key', 'secret', 'Brave')`)
await asUser(userB)
await db.query(`select public.save_push_subscription('https://push.example/abc', 'key2', 'secret2', 'Brave')`)
await asService()
const subscriptions = (await db.query(`select user_id, p256dh from public.watch_push_subscriptions`)).rows
assert.deepEqual(subscriptions, [{ user_id: userB, p256dh: 'key2' }])
console.log('PASS: a browser subscription moves to the account signed in on it')

await asUser(userA)
await db.query(`select public.disconnect_telegram()`)
assert.equal((await one(`select telegram_enabled from public.watch_settings where user_id = $1`, [userA])).telegram_enabled, false)
const status = (await one(`select public.watch_status() as status`)).status
assert.deepEqual(status, { max_active_searches: 3, min_interval_minutes: 3, load_factor: 1, paused_until: null })
console.log('PASS: watch status exposes limits without private job state')

await rejects(`select * from public.ebay_api_state`, /permission denied/, 'job state is private')

/* ---------- Clean-up ---------- */

await asService()
await db.query(`update public.watch_items set first_seen_at = now() - interval '90 days'`)
const removed = (await one(`select public.purge_watch_items(60) as removed`)).removed
assert.equal(removed, 2, 'old baseline rows are purged; new and added rows stay')
console.log('PASS: purge removes old hidden listings only')

await db.close()
