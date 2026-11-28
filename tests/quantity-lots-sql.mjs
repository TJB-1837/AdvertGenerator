import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const { PGlite } = await import(process.env.ADRAFTEO_PGLITE_MODULE ? pathToFileURL(process.env.ADRAFTEO_PGLITE_MODULE).href : '@electric-sql/pglite')
const db = new PGlite()
try {
  await db.exec(`create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.templates(id uuid primary key);
    grant usage on schema public,auth to authenticated; grant execute on function auth.uid() to authenticated;`)
  for (const file of ['inventory.sql', 'quantity-lots.sql', 'quantity-lots.sql', 'inventory-integrity.sql', 'inventory-integrity.sql']) await db.exec(fs.readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8'))
  await db.exec(`grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into auth.users values('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
    set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
    insert into public.inventory_lots(id,user_id,name,seller_to_forwarder_cost) values('10000000-0000-0000-0000-000000000001',auth.uid(),'Blind bags',10.01);
    insert into public.inventory_items(id,user_id,lot_id,name,quantity,base_purchase_price,seller_to_forwarder_cost,purchase_price,final_price)
    values('20000000-0000-0000-0000-000000000001',auth.uid(),'10000000-0000-0000-0000-000000000001','Bag',5,100.01,5.01,105.02,105.02);`)
  const snapshot = async () => (await db.query('select public.inventory_workspace_snapshot() as data')).rows[0].data
  const call = async (fn, args) => (await db.query(`select public.${fn}(${args.map((_, index) => `$${index + 1}`).join(',')}) as data`, args)).rows[0].data
  let state = await call('save_inventory_shipment', [JSON.stringify({ name: 'Import', forwarder_to_home: 15.01, vat_mode: 'none', allocations: [{ item_id: '20000000-0000-0000-0000-000000000001', quantity: 3, allocated_cost: 15.01 }] })])
  const before = state.items[0]
  const shipmentId = state.shipments[0].id
  state = await call('split_inventory_item', [before.id, 2, 'kept', before.updated_at])
  assert.equal(state.items.length, 2)
  assert.equal(state.items.reduce((sum, item) => sum + item.quantity, 0), 5)
  for (const key of ['base_purchase_price', 'seller_to_forwarder_cost', 'inbound_cost', 'lot_shipping_cost', 'purchase_price']) {
    assert.equal(Math.round(state.items.reduce((sum, item) => sum + Number(item[key]), 0)*100), Math.round(Number(before[key])*100), key)
  }
  assert.equal(state.items.find((item) => item.status === 'kept').quantity, 2)
  assert.equal(Number(state.items.find((item) => item.status === 'kept').inbound_cost), 6)
  assert.equal(state.allocations.reduce((sum, row) => sum + Number(row.quantity), 0), 3)
  assert.equal(Math.round(state.allocations.reduce((sum, row) => sum + Number(row.allocated_cost), 0)*100), 1501)
  await assert.rejects(() => call('split_inventory_item', [before.id, 99, 'kept', before.updated_at]))
  await db.exec("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false)")
  await assert.rejects(() => call('split_inventory_item', [before.id, 1, 'sold', before.updated_at]))
  await db.exec("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false)")
  const draft = { id: state.lots[0].id, updated_at: state.lots[0].updated_at, name: 'Updated lot', notes: 'Test', goods_total: 100.01, shipping_total: 12.01, items: [...state.items, { name: 'New bag', quantity: 2, status: 'to_list' }] }
  state = await call('save_inventory_lot_items', [JSON.stringify(draft)])
  assert.equal(state.items.length, 3)
  assert.equal(state.items.reduce((sum, item) => sum + item.quantity, 0), 7)
  assert.equal(Math.round(Number(state.lots[0].final_price)*100), 13204)
  assert.ok(Number(state.items.find((item) => item.name === 'New bag').inbound_cost) > 0)
  assert.equal(Math.round(state.items.reduce((sum,item) => sum+Number(item.inbound_cost),0)*100),1501)
  assert.equal(Math.round(state.items.reduce((sum, item) => sum + Number(item.base_purchase_price), 0)*100), 10001)
  const fresh = { ...draft, updated_at: state.lots[0].updated_at, items: state.items }
  await assert.rejects(() => call('save_inventory_lot_items', [JSON.stringify({ ...fresh, items: [...state.items, state.items[0]] })]))
  assert.equal((await snapshot()).items.length, 3)
  await assert.rejects(() => call('save_inventory_lot_items', [JSON.stringify({ ...fresh, items: state.items.slice(1) })]))
  assert.equal((await snapshot()).lots[0].name, 'Updated lot')
  await assert.rejects(() => call('save_inventory_lot_items', [JSON.stringify(draft)]))
  // Reducing quantities and explicitly removing a row keeps every shipment cent.
  const removed = state.items.find((item) => item.id === before.id)
  const removalDraft = { ...fresh,
    items: state.items.filter((item) => item.id !== removed.id).map((item) => ({ ...item, quantity: 1 })),
    removed_items: [{ id: removed.id, updated_at: removed.updated_at }],
  }
  const beforeFailedRemoval = await snapshot()
  await assert.rejects(() => call('save_inventory_lot_items',[JSON.stringify({ ...removalDraft, shipping_total: -1 })]))
  assert.deepEqual(await snapshot(),beforeFailedRemoval)
  state = await call('save_inventory_lot_items', [JSON.stringify(removalDraft)])
  assert.equal(state.items.length,2)
  assert.equal(Math.round(Number(state.lots[0].final_price)*100),12903)
  assert.equal(Math.round(state.allocations.reduce((sum,row) => sum+Number(row.allocated_cost),0)*100),1501)
  assert.equal(state.allocations.reduce((sum,row) => sum+Number(row.quantity),0),2)
  state = await call('delete_inventory_shipment', [shipmentId])
  assert.equal(state.allocations.length, 0)
  assert.equal(state.items.reduce((sum, item) => sum + Number(item.inbound_cost), 0), 0)
  assert.equal(Math.round(Number(state.lots[0].final_price)*100), 11402)
  await db.exec(`insert into public.inventory_items(id,user_id,name,quantity,base_purchase_price,seller_to_forwarder_cost,purchase_price,final_price,target_sale_price,sale_price,selling_fees,status)
    values('20000000-0000-0000-0000-000000000099',auth.uid(),'Standalone',3,10.01,2.01,12.02,12.02,20.01,18.01,3.01,'sold')`)
  const standalone = (await snapshot()).items.find((item) => item.name === 'Standalone')
  state = await call('split_inventory_item', [standalone.id, 1, 'kept', standalone.updated_at])
  const parts = state.items.filter((item) => item.name === 'Standalone')
  for (const field of ['base_purchase_price','seller_to_forwarder_cost','purchase_price','final_price','target_sale_price','sale_price','selling_fees']) {
    assert.equal(Math.round(parts.reduce((sum,item) => sum+Number(item[field]),0)*100),Math.round(Number(standalone[field])*100),field)
  }
  const remaining = parts.find((item) => item.status === 'sold')
  state = await call('save_inventory_shipment', [JSON.stringify({ name: 'Partial', forwarder_to_home: 10.01, vat_mode: 'none', allocations: [{ item_id: remaining.id, quantity: 1, allocated_cost: 10.01 }] })])
  const partial = state.shipments[0]
  const latest = state.items.find((item) => item.id === remaining.id)
  // Add physical units so the moved fee can be positive while moved shipped units round to zero.
  await db.query('update public.inventory_items set quantity=10,updated_at=now() where id=$1',[latest.id])
  const source = (await snapshot()).items.find((item) => item.id===latest.id)
  state = await call('split_inventory_item',[source.id,1,'kept',source.updated_at])
  const costOnly = state.allocations.find((row) => Number(row.quantity)===0)
  assert.ok(costOnly)
  assert.equal(Number(costOnly.allocated_cost),1)
  const beforeMigration = JSON.stringify(state.allocations)
  await db.exec('reset role')
  await db.exec(fs.readFileSync(new URL('../supabase/quantity-lots.sql',import.meta.url),'utf8'))
  await db.exec('set role authenticated')
  assert.equal(JSON.stringify((await snapshot()).allocations),beforeMigration)
  state = await call('delete_inventory_shipment',[partial.id])
  assert.equal(state.items.reduce((sum,item) => sum+Number(item.inbound_cost),0),0)
  // A shipment can cover another lot or standalone rows: preserve those shares.
  await db.exec(`insert into public.inventory_lots(id,user_id,name) values('10000000-0000-0000-0000-000000000002',auth.uid(),'Shared imports');
    insert into public.inventory_items(id,user_id,lot_id,name,quantity,base_purchase_price,purchase_price,final_price) values
    ('20000000-0000-0000-0000-000000000071',auth.uid(),'10000000-0000-0000-0000-000000000002','First',1,10,10,10),
    ('20000000-0000-0000-0000-000000000072',auth.uid(),'10000000-0000-0000-0000-000000000002','Second',2,20,20,20);`)
  state = await call('save_inventory_shipment',[JSON.stringify({name:'Shared shipment',forwarder_to_home:10.02,vat_mode:'none',allocations:[
    {item_id:'20000000-0000-0000-0000-000000000071',quantity:1,allocated_cost:3.01},
    {item_id:source.id,quantity:1,allocated_cost:7.01},
  ]})])
  const sharedShipment = state.shipments.find((shipment) => shipment.name==='Shared shipment')
  state = await call('save_inventory_shipment',[JSON.stringify({name:'Second shipment',forwarder_to_home:2.01,vat_mode:'none',allocations:[
    {item_id:'20000000-0000-0000-0000-000000000072',quantity:1,allocated_cost:2.01},
  ]})])
  const outside = state.items.find((item) => item.id===source.id)
  const otherLot = state.lots.find((lot) => lot.name==='Shared imports')
  const deleted = state.items.find((item) => item.name==='First')
  const kept = state.items.find((item) => item.name==='Second')
  state = await call('save_inventory_lot_items',[JSON.stringify({id:otherLot.id,updated_at:otherLot.updated_at,name:otherLot.name,goods_total:30,shipping_total:0,
    items:[kept,{name:'Added',quantity:1,status:'in_stock'}],removed_items:[{id:deleted.id,updated_at:deleted.updated_at}],
  })])
  assert.equal(Number(state.items.find((item) => item.id===outside.id).purchase_price),Number(outside.purchase_price))
  assert.equal(Number(state.items.find((item) => item.id===outside.id).inbound_cost),7.01)
  assert.equal(Math.round(state.items.filter((item) => item.lot_id===otherLot.id).reduce((sum,item) => sum+Number(item.inbound_cost),0)*100),502)
  assert.equal(Math.round(state.allocations.filter((allocation) => allocation.shipment_id===sharedShipment.id).reduce((sum,row) => sum+Number(row.allocated_cost),0)*100),1002)
  state = await call('delete_inventory_shipment',[sharedShipment.id])
  assert.equal(Math.round(state.items.filter((item) => item.lot_id===otherLot.id).reduce((sum,item) => sum+Number(item.inbound_cost),0)*100),201)
  assert.equal(Number(state.items.find((item) => item.id===outside.id).inbound_cost),0)
  console.log('PASS: exact split fees, lot addition/removal and quantity redistribution, zero-quantity cost shares, reversible shipments, RLS, rollback, stale edits and idempotent migration')
} catch (error) {
  console.error({ message: error.message, where: error.where, stack: error instanceof assert.AssertionError ? error.stack : undefined })
  process.exitCode = 1
} finally { await db.close() }
