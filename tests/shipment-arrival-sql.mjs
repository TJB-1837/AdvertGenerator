import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const { PGlite } = await import(
  process.env.ADRAFTEO_PGLITE_MODULE ? pathToFileURL(process.env.ADRAFTEO_PGLITE_MODULE).href : '@electric-sql/pglite'
)

const owner = '00000000-0000-0000-0000-000000000001'
const db = new PGlite()
const call = async (fn, args) =>
  (await db.query(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) as data`, args)).rows[0].data
const statusOf = (state, id) => state.items.find((item) => item.id === id)?.status

try {
  await db.exec(`create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.templates(id uuid primary key);
    grant usage on schema public,auth to authenticated; grant execute on function auth.uid() to authenticated;`)
  for (const file of ['inventory.sql', 'quantity-lots.sql', 'inventory-integrity.sql', 'shipment-arrival.sql', 'shipment-arrival.sql']) {
    await db.exec(fs.readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8'))
  }
  console.log('PASS: shipment arrival migration applies repeatedly')

  await db.exec(`grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into auth.users values ('${owner}');
    set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);
    insert into public.inventory_lots(id,user_id,name,status) values
      ('10000000-0000-0000-0000-000000000001',auth.uid(),'Travelling lot','in_transit'),
      ('10000000-0000-0000-0000-000000000002',auth.uid(),'Other lot','in_transit');
    insert into public.inventory_items(id,user_id,lot_id,name,quantity,status,base_purchase_price) values
      ('20000000-0000-0000-0000-000000000001',auth.uid(),null,'Sneakers',1,'in_transit',100),
      ('20000000-0000-0000-0000-000000000002',auth.uid(),null,'Already listed',1,'listed',50),
      ('20000000-0000-0000-0000-000000000003',auth.uid(),'10000000-0000-0000-0000-000000000001','Lot item',4,'in_transit',40),
      ('20000000-0000-0000-0000-000000000004',auth.uid(),null,'Not in shipment',1,'in_transit',30),
      ('20000000-0000-0000-0000-000000000005',auth.uid(),'10000000-0000-0000-0000-000000000002','Other lot item',2,'in_transit',20);`)

  let state = await call('save_inventory_shipment', [JSON.stringify({
    name: 'November import', forwarder_to_home: 30, vat_mode: 'none',
    allocations: [
      { item_id: '20000000-0000-0000-0000-000000000001', quantity: 1, allocated_cost: 10 },
      { item_id: '20000000-0000-0000-0000-000000000002', quantity: 1, allocated_cost: 10 },
      { item_id: '20000000-0000-0000-0000-000000000003', quantity: 4, allocated_cost: 10 },
    ],
  })])
  assert.equal(statusOf(state, '20000000-0000-0000-0000-000000000001'), 'in_stock', 'in-transit item arrives')
  assert.equal(statusOf(state, '20000000-0000-0000-0000-000000000002'), 'listed', 'other statuses are kept')
  assert.equal(statusOf(state, '20000000-0000-0000-0000-000000000003'), 'in_stock', 'lot item arrives')
  assert.equal(statusOf(state, '20000000-0000-0000-0000-000000000004'), 'in_transit', 'items outside the shipment are untouched')
  assert.equal(state.lots.find((lot) => lot.id === '10000000-0000-0000-0000-000000000001').status, 'in_stock', 'its lot arrives')
  assert.equal(state.lots.find((lot) => lot.id === '10000000-0000-0000-0000-000000000002').status, 'in_transit', 'other lots are untouched')
  console.log('PASS: the returned snapshot already shows selected in-transit items and lots as in stock')

  // A split copies allocation rows of an older shipment: it must not change statuses.
  await db.exec(`update public.inventory_items set status='in_transit' where id='20000000-0000-0000-0000-000000000003'`)
  const item = (await db.query(`select updated_at from public.inventory_items where id='20000000-0000-0000-0000-000000000003'`)).rows[0]
  state = await call('split_inventory_item', ['20000000-0000-0000-0000-000000000003', 1, 'kept', item.updated_at])
  assert.equal(statusOf(state, '20000000-0000-0000-0000-000000000003'), 'in_transit', 'splitting keeps the remaining status')
  console.log('PASS: quantity splits of shipped items do not change statuses')
} finally {
  await db.close()
}
