-- Run AFTER inventory.sql and quantity-lots.sql. Safe to run several times.
--
-- 1. The database, not the browser, derives purchase_price and final_price from
--    their cost components. A stale browser tab can no longer write a cost total
--    that disagrees with the shipment allocations stored in the database.
-- 2. Lots are created (and duplicated) with their items in one transaction.

create or replace function public.derive_inventory_item_cost()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.purchase_price := coalesce(new.base_purchase_price, 0) + coalesce(new.seller_to_forwarder_cost, 0)
    + coalesce(new.lot_shipping_cost, 0) + coalesce(new.inbound_cost, 0);
  new.final_price := new.purchase_price;
  return new;
end;
$$;

revoke all on function public.derive_inventory_item_cost() from public;

drop trigger if exists inventory_items_derive_cost on public.inventory_items;
create trigger inventory_items_derive_cost
  before insert or update on public.inventory_items
  for each row execute function public.derive_inventory_item_cost();

-- Items outside lots that already carry an inconsistent total are repaired once.
update public.inventory_items
set purchase_price = base_purchase_price + seller_to_forwarder_cost + lot_shipping_cost + inbound_cost
where purchase_price is distinct from base_purchase_price + seller_to_forwarder_cost + lot_shipping_cost + inbound_cost
   or final_price is distinct from base_purchase_price + seller_to_forwarder_cost + lot_shipping_cost + inbound_cost;

-- draft = { "lot": { name, notes, status, ... }, "items": [ { name, quantity, base_purchase_price, ... } ] }
-- Shipment costs (inbound_cost) always start at zero: they only come from shipments.
create or replace function public.create_inventory_lot(draft jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  lot_data jsonb := draft->'lot';
  new_lot_id uuid;
begin
  if owner_id is null then raise exception 'Authentication required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  if jsonb_typeof(lot_data) is distinct from 'object' then raise exception 'Lot details required'; end if;
  if nullif(btrim(lot_data->>'name'), '') is null then raise exception 'Lot name required'; end if;
  if jsonb_typeof(draft->'items') is distinct from 'array' or jsonb_array_length(draft->'items') = 0 then
    raise exception 'Add at least one item';
  end if;
  if exists (select 1 from jsonb_array_elements(draft->'items') r where nullif(btrim(r.value->>'name'), '') is null) then
    raise exception 'Item name required';
  end if;
  if exists (
    select 1 from (
      select nullif(lot_data->>'template_id', '') as template_id
      union all
      select nullif(r.value->>'template_id', '') from jsonb_array_elements(draft->'items') r
    ) refs
    where refs.template_id is not null
      and not exists (select 1 from public.templates t where t.id = refs.template_id::uuid)
  ) then
    raise exception 'Template not available';
  end if;

  insert into public.inventory_lots (
    user_id, name, notes, template_id, status, purchase_date, purchase_price, final_price,
    seller_to_forwarder_cost, target_sale_price, sale_date, sale_price, selling_fees
  ) values (
    owner_id,
    btrim(lot_data->>'name'),
    nullif(btrim(coalesce(lot_data->>'notes', '')), ''),
    nullif(lot_data->>'template_id', '')::uuid,
    coalesce(nullif(lot_data->>'status', ''), 'in_stock'),
    nullif(lot_data->>'purchase_date', '')::date,
    0,
    0,
    coalesce(nullif(lot_data->>'seller_to_forwarder_cost', '')::numeric, 0),
    nullif(lot_data->>'target_sale_price', '')::numeric,
    nullif(lot_data->>'sale_date', '')::date,
    nullif(lot_data->>'sale_price', '')::numeric,
    coalesce(nullif(lot_data->>'selling_fees', '')::numeric, 0)
  ) returning id into new_lot_id;

  -- created_at follows the submitted order, which drives the lot shipping split.
  insert into public.inventory_items (
    user_id, lot_id, name, quantity, status, item_type, condition, platform, platforms,
    purchase_date, base_purchase_price, seller_to_forwarder_cost, lot_shipping_cost, inbound_cost,
    target_sale_price, sale_date, sale_price, selling_fees, template_id, notes, created_at
  )
  select
    owner_id,
    new_lot_id,
    btrim(r.value->>'name'),
    greatest(1, coalesce(nullif(r.value->>'quantity', '')::integer, 1)),
    coalesce(nullif(r.value->>'status', ''), 'in_stock'),
    nullif(btrim(coalesce(r.value->>'item_type', '')), ''),
    nullif(btrim(coalesce(r.value->>'condition', '')), ''),
    case when jsonb_typeof(r.value->'platforms') = 'array' then r.value->'platforms'->>0 else nullif(r.value->>'platform', '') end,
    case when jsonb_typeof(r.value->'platforms') = 'array'
      then array(select jsonb_array_elements_text(r.value->'platforms')) else '{}'::text[] end,
    nullif(r.value->>'purchase_date', '')::date,
    coalesce(nullif(r.value->>'base_purchase_price', '')::numeric, 0),
    coalesce(nullif(r.value->>'seller_to_forwarder_cost', '')::numeric, 0),
    0,
    0,
    nullif(r.value->>'target_sale_price', '')::numeric,
    nullif(r.value->>'sale_date', '')::date,
    nullif(r.value->>'sale_price', '')::numeric,
    coalesce(nullif(r.value->>'selling_fees', '')::numeric, 0),
    nullif(r.value->>'template_id', '')::uuid,
    nullif(btrim(coalesce(r.value->>'notes', '')), ''),
    now() + r.ordinality * interval '1 microsecond'
  from jsonb_array_elements(draft->'items') with ordinality r(value, ordinality);

  perform public.recalculate_inventory_lot(new_lot_id);
  return public.inventory_workspace_snapshot();
end;
$$;

revoke all on function public.create_inventory_lot(jsonb) from public;
grant execute on function public.create_inventory_lot(jsonb) to authenticated;
