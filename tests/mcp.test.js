import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { handleMcpRequest, protectedResourceMetadata } from '../mcp/http.js'
import { summarizeInventory } from '../mcp/server.js'

const config = { supabaseUrl: 'https://project.supabase.co', supabaseKey: 'anon-key', publicUrl: 'https://adrafteo.com' }
const validToken = `header.${Buffer.from(JSON.stringify({ client_id: 'claude', scope: 'openid email', exp: 9999999999 })).toString('base64url')}.signature`

// Minimal stand-in for supabase-js: in-memory rows, and a log of every write and header.
function fakeSupabase() {
  const data = {
    templates: [
      { id: '11111111-1111-4111-8111-111111111111', user_id: 'user-1', name: 'Sneakers', title: '[Brand] [Model] - Size [Size]', content: 'Authentic [Brand] [Model], [Condition]. Ships fast.', updated_at: '2026-11-01' },
    ],
    cross_variables: [{ variable_name: 'Brand', default_value: 'Nike' }],
    inventory_lots: [{ id: '22222222-2222-4222-8222-222222222222', name: 'Bundle', status: 'in_stock' }],
    inventory_items: [
      { id: '33333333-3333-4333-8333-333333333333', lot_id: null, name: 'Jordan 1 Chicago', status: 'listed', quantity: 1, item_type: 'Sneakers', condition: 'Very good', platforms: ['Vinted'], purchase_date: '2026-01-10', base_purchase_price: 100, seller_to_forwarder_cost: 5, lot_shipping_cost: 0, inbound_cost: 15, purchase_price: 120, final_price: 120, target_sale_price: 180, sale_price: null, selling_fees: 0, notes: 'Box damaged', created_at: '2026-01-10' },
      { id: '44444444-4444-4444-8444-444444444444', lot_id: '22222222-2222-4222-8222-222222222222', name: 'Dunk Low', status: 'sold', quantity: 2, item_type: 'Sneakers', condition: 'New', platforms: ['eBay'], purchase_date: '2026-02-01', base_purchase_price: 140, seller_to_forwarder_cost: 0, lot_shipping_cost: 10, inbound_cost: 0, purchase_price: 150, final_price: 150, target_sale_price: 220, sale_price: 240, sale_date: '2026-03-01', selling_fees: 20, notes: null, created_at: '2026-02-01' },
    ],
  }
  const log = { writes: [], headers: null, tokens: [] }
  const query = (table) => {
    const state = { table, filters: [], op: 'select' }
    const builder = {
      select: () => builder,
      order: () => builder,
      eq: (column, value) => (state.filters.push([column, value]), builder),
      insert: (payload) => ((state.op = 'insert'), (state.payload = payload), builder),
      update: (payload) => ((state.op = 'update'), (state.payload = payload), builder),
      single: () => ((state.one = true), builder),
      maybeSingle: () => ((state.one = true), builder),
      then(resolve) {
        let rows = (data[table] ?? []).filter((row) => state.filters.every(([column, value]) => row[column] === value))
        if (state.op === 'insert') {
          rows = [{ id: '55555555-5555-4555-8555-555555555555', updated_at: '2026-11-28', ...state.payload }]
          data[table].push(rows[0])
        }
        if (state.op === 'update') rows = rows.map((row) => Object.assign(row, state.payload))
        if (state.op !== 'select') log.writes.push({ table, op: state.op, payload: state.payload, filters: state.filters })
        return Promise.resolve({ data: state.one ? rows[0] ?? null : rows, error: null }).then(resolve)
      },
    }
    return builder
  }
  const makeClient = (url, key, options) => {
    log.headers = options.global.headers
    return {
      auth: {
        async getUser(token) {
          log.tokens.push(token)
          return token === validToken ? { data: { user: { id: 'user-1' } }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } }
        },
      },
      from: query,
      async rpc(name) {
        assert.equal(name, 'inventory_workspace_snapshot')
        return { data: { items: data.inventory_items, lots: data.inventory_lots, shipments: [], allocations: [] }, error: null }
      },
    }
  }
  return { data, log, makeClient }
}

async function connect(fake, token = validToken) {
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL('https://adrafteo.com/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: (url, init) => handleMcpRequest(new Request(url, init), { config, makeClient: fake.makeClient }),
  })
  await client.connect(transport)
  return client
}

const parse = (result) => JSON.parse(result.content[0].text)

test('requests without a valid token get the OAuth discovery challenge', async () => {
  const fake = fakeSupabase()
  const missing = await handleMcpRequest(new Request('https://adrafteo.com/mcp', { method: 'POST' }), { config, makeClient: fake.makeClient })
  assert.equal(missing.status, 401)
  assert.match(missing.headers.get('www-authenticate'), /resource_metadata="https:\/\/adrafteo\.com\/\.well-known\/oauth-protected-resource\/mcp"/)

  const invalid = await handleMcpRequest(
    new Request('https://adrafteo.com/mcp', { method: 'POST', headers: { Authorization: 'Bearer forged' } }),
    { config, makeClient: fake.makeClient },
  )
  assert.equal(invalid.status, 401)
  assert.match(invalid.headers.get('www-authenticate'), /error="invalid_token"/)
})

test('protected resource metadata points Claude to Supabase Auth', async () => {
  const response = protectedResourceMetadata(new Request('https://adrafteo.com/.well-known/oauth-protected-resource/mcp'), config)
  const metadata = await response.json()
  assert.equal(metadata.resource, 'https://adrafteo.com/mcp')
  assert.deepEqual(metadata.authorization_servers, ['https://project.supabase.co/auth/v1'])
})

test('tools run with the seller token and expose the documented catalogue', async () => {
  const fake = fakeSupabase()
  const client = await connect(fake)
  assert.equal(fake.log.headers.Authorization, `Bearer ${validToken}`, 'queries carry the seller token, so RLS applies')
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map((entry) => entry.name).sort(), [
    'create_template', 'generate_listing', 'get_inventory_item', 'get_inventory_overview', 'get_template',
    'list_import_shipments', 'list_lots', 'list_templates', 'search_inventory', 'update_inventory_item', 'update_template',
  ])
  const readOnly = tools.filter((entry) => entry.annotations?.readOnlyHint).map((entry) => entry.name)
  assert.equal(readOnly.includes('update_inventory_item'), false)
  assert.equal(readOnly.includes('search_inventory'), true)
  await client.close()
})

test('overview and search report costs, profit and stock age in EUR', async () => {
  const fake = fakeSupabase()
  const client = await connect(fake)
  const overview = parse(await client.callTool({ name: 'get_inventory_overview', arguments: {} }))
  assert.equal(overview.currency, 'EUR')
  assert.equal(overview.sales.revenue_eur, 240)
  assert.equal(overview.sales.profit_eur, 70)
  assert.equal(overview.stock.cost_eur, 120)
  assert.equal(overview.sales.by_platform.eBay.profit_eur, 70)

  const search = parse(await client.callTool({ name: 'search_inventory', arguments: { status: ['listed'], query: 'jordan' } }))
  assert.equal(search.total, 1)
  assert.equal(search.items[0].cost_eur, 120)
  assert.ok(search.items[0].days_since_purchase > 300)

  const detail = parse(await client.callTool({ name: 'get_inventory_item', arguments: { item_id: '44444444-4444-4444-8444-444444444444' } }))
  assert.deepEqual(detail.lot, { id: '22222222-2222-4222-8222-222222222222', name: 'Bundle' })
  assert.equal(detail.cost_breakdown_eur.lot_shipping_share, 10)
  assert.equal(detail.roi_percent, 46.7)
  await client.close()
})

test('generate_listing fills variables from the item, cross variables and explicit values', async () => {
  const fake = fakeSupabase()
  const client = await connect(fake)
  const listing = parse(await client.callTool({
    name: 'generate_listing',
    arguments: { template_id: '11111111-1111-4111-8111-111111111111', item_id: '33333333-3333-4333-8333-333333333333', values: { model: 'Jordan 1' } },
  }))
  assert.equal(listing.title, 'Nike Jordan 1 - Size')
  assert.equal(listing.description, 'Authentic Nike Jordan 1, Very good. Ships fast.')
  assert.deepEqual(listing.missing_variables, ['Size'])
  await client.close()
})

test('write tools save only allowed fields and report errors as tool errors', async () => {
  const fake = fakeSupabase()
  const client = await connect(fake)
  const created = parse(await client.callTool({ name: 'create_template', arguments: { name: 'Jackets', title: '[Brand] jacket', content: 'Size [Size]' } }))
  assert.deepEqual(created.created.variables, ['Brand', 'Size'])
  assert.equal(fake.log.writes[0].payload.user_id, 'user-1')

  const sold = parse(await client.callTool({
    name: 'update_inventory_item',
    arguments: { item_id: '33333333-3333-4333-8333-333333333333', status: 'sold', sale_price_eur: 175, sale_date: '2026-11-27', selling_fees_eur: 12.5 },
  }))
  const write = fake.log.writes.at(-1)
  assert.deepEqual(Object.keys(write.payload).sort(), ['sale_date', 'sale_price', 'selling_fees', 'status'])
  assert.equal(sold.updated.status, 'sold')

  const missing = await client.callTool({ name: 'update_inventory_item', arguments: { item_id: '99999999-9999-4999-8999-999999999999', status: 'sold' } })
  assert.equal(missing.isError, true)
  assert.match(missing.content[0].text, /not found/)

  const invalid = await client.callTool({ name: 'update_inventory_item', arguments: { item_id: '33333333-3333-4333-8333-333333333333', sale_price_eur: -5 } })
  assert.equal(invalid.isError, true, 'negative amounts are rejected before reaching the database')
  await client.close()
})

test('sales period filters the overview by sale date', () => {
  const items = [
    { status: 'sold', sale_date: '2026-01-15', sale_price: 100, purchase_price: 60, selling_fees: 10, quantity: 1 },
    { status: 'sold', sale_date: '2026-03-15', sale_price: 50, purchase_price: 20, selling_fees: 5, quantity: 1 },
  ]
  const summary = summarizeInventory({ items, lots: [], shipments: [] }, { from: '2026-02-01' })
  assert.equal(summary.sales.items, 1)
  assert.equal(summary.sales.profit_eur, 25)
})
