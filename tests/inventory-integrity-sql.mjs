import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const { PGlite } = await import(
  process.env.ADRAFTEO_PGLITE_MODULE
    ? pathToFileURL(process.env.ADRAFTEO_PGLITE_MODULE).href
    : '@electric-sql/pglite'
)

const owner = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const db = new PGlite()
const call = async (fn, args) =>
  (await db.query(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) as data`, args)).rows[0].data
const as = (user) => db.exec(`select set_config('request.jwt.claim.sub','${user}',false)`)

try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated; grant execute on function auth.uid() to authenticated;`)
  for (const file of ['templates.sql', 'templates.sql', 'cross_variables.sql', 'templates.sql', 'inventory.sql', 'quantity-lots.sql', 'inventory-integrity.sql', 'inventory-integrity.sql']) {
    await db.exec(fs.readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8'))
  }
  console.log('PASS: templates and integrity migrations apply repeatedly')

  await db.exec(`grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into auth.users values ('${owner}'),('${other}');
    insert into public.templates(id,user_id,name,title,content) values
      ('30000000-0000-0000-0000-000000000001','${owner}','Mine','[Brand]','x'),
      ('30000000-0000-0000-0000-000000000002','${other}','Theirs','[Brand]','x');
    set role authenticated;`)
  await as(owner)

  // updated_at is maintained by the database on every template edit.
  const before = (await db.query(`select updated_at from public.templates where id='30000000-0000-0000-0000-000000000001'`)).rows[0].updated_at
  await db.exec(`select pg_sleep(0.01); update public.templates set name='Mine v2' where id='30000000-0000-0000-0000-000000000001'`)
  const after = (await db.query(`select updated_at from public.templates where id='30000000-0000-0000-0000-000000000001'`)).rows[0].updated_at
  assert.ok(after > before, 'template updated_at moves forward')
  assert.equal((await db.query('select count(*)::int as n from public.templates')).rows[0].n, 1, 'RLS hides other templates')
  console.log('PASS: template updated_at trigger and RLS')

  // A lot and its items are created together, in the submitted order, with no shipment costs.
  let state = await call('create_inventory_lot', [JSON.stringify({
    lot: { name: ' Bundle ', notes: '', status: 'in_stock', purchase_date: null, seller_to_forwarder_cost: 10, template_id: '30000000-0000-0000-0000-000000000001', target_sale_price: '', selling_fees: 0 },
    items: [
      { name: 'First', quantity: 3, base_purchase_price: 30, seller_to_forwarder_cost: 0, inbound_cost: 999, lot_shipping_cost: 999, purchase_price: 5000, platforms: ['Vinted', 'eBay'], template_id: '' },
      { name: 'Second', quantity: 1, base_purchase_price: 20, seller_to_forwarder_cost: 2, status: 'kept' },
    ],
  })])
  assert.equal(state.lots.length, 1)
  const lot = state.lots[0]
  assert.equal(lot.name, 'Bundle')
  const items = state.items.filter((item) => item.lot_id === lot.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  assert.deepEqual(items.map((item) => item.name), ['First', 'Second'])
  assert.deepEqual(items.map((item) => Number(item.inbound_cost)), [0, 0], 'client shipment costs are ignored')
  assert.deepEqual(items.map((item) => Number(item.lot_shipping_cost)), [7.5, 2.5], 'lot shipping split by quantity')
  assert.deepEqual(items.map((item) => Number(item.purchase_price)), [37.5, 24.5], 'cost derived by the database')
  assert.deepEqual(items[0].platforms, ['Vinted', 'eBay'])
  assert.equal(items[0].platform, 'Vinted')
  assert.equal(Number(lot.purchase_price), 62)
  console.log('PASS: lot created atomically with derived costs')

  // A stale browser total can no longer disagree with the cost components.
  await db.exec(`update public.inventory_items set purchase_price = 1, final_price = 1, inbound_cost = 4 where id = '${items[1].id}'`)
  const repaired = (await db.query(`select purchase_price, final_price from public.inventory_items where id='${items[1].id}'`)).rows[0]
  assert.equal(Number(repaired.purchase_price), 28.5)
  assert.equal(Number(repaired.final_price), 28.5)
  console.log('PASS: purchase and final prices always equal their components')

  // Invalid input rolls back the lot as well as its items.
  const countLots = async () => (await db.query('select count(*)::int as n from public.inventory_lots')).rows[0].n
  for (const [draft, message] of [
    [{ lot: { name: 'Broken' }, items: [{ name: 'Ok', base_purchase_price: 1 }, { name: ' ', base_purchase_price: 1 }] }, /Item name required/],
    [{ lot: { name: 'Broken' }, items: [{ name: 'Ok', base_purchase_price: -1 }] }, /check constraint/],
    [{ lot: { name: 'Broken' }, items: [] }, /Add at least one item/],
    [{ lot: { name: 'Broken', template_id: '30000000-0000-0000-0000-000000000002' }, items: [{ name: 'Ok' }] }, /Template not available/],
  ]) {
    await assert.rejects(call('create_inventory_lot', [JSON.stringify(draft)]), message)
  }
  assert.equal(await countLots(), 1, 'failed creations leave nothing behind')
  console.log('PASS: invalid lots roll back completely, including foreign templates')

  await as(other)
  state = await call('create_inventory_lot', [JSON.stringify({ lot: { name: 'Other lot' }, items: [{ name: 'X', base_purchase_price: 1 }] })])
  assert.equal(state.lots.length, 1, 'snapshot only returns the caller lots')
  assert.equal(state.lots[0].user_id, other)
  await as('')
  await assert.rejects(call('create_inventory_lot', [JSON.stringify({ lot: { name: 'Anon' }, items: [{ name: 'X' }] })]), /Authentication required/)
  console.log('PASS: lots belong to the caller and require authentication')
} finally {
  await db.close()
}
