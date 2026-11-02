-- Run AFTER inventory.sql. Atomic quantity splitting and full lot editing.
-- A zero-quantity allocation carries an accounting share of existing shipment
-- costs, without claiming that an additional physical unit travelled.
alter table public.inventory_shipment_allocations drop constraint if exists inventory_shipment_allocations_quantity_check;
alter table public.inventory_shipment_allocations add constraint inventory_shipment_allocations_quantity_check check (quantity >= 0);
comment on column public.inventory_shipment_allocations.quantity is 'Physical shipment quantity; zero is allowed for a redistributed cost-only share after splitting or editing a lot.';
create or replace function public.split_inventory_item(item_id uuid, split_quantity integer, split_status text, expected_updated_at timestamptz)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  original public.inventory_items%rowtype;
  child public.inventory_items%rowtype;
  allocation record;
  moved_quantity numeric;
  moved_cost numeric;
  moved_inbound numeric := 0;
  tracked_inbound numeric := 0;
  ratio numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text, 0));
  select * into original from public.inventory_items where id=item_id and user_id=auth.uid() for update;
  if not found then raise exception 'Item not found'; end if;
  if original.updated_at is distinct from expected_updated_at then raise exception 'Item changed. Reload before splitting.'; end if;
  if split_quantity is null or split_quantity < 1 or split_quantity >= original.quantity then raise exception 'Keep at least one unit in each row'; end if;
  if split_status is null or split_status not in ('kept','in_transit','in_stock','to_list','listed','sold') then raise exception 'Invalid status'; end if;
  ratio := split_quantity::numeric / original.quantity;
  child := original;
  child.id := gen_random_uuid();
  child.quantity := split_quantity;
  child.status := split_status;
  child.base_purchase_price := round(original.base_purchase_price * ratio, 2);
  child.seller_to_forwarder_cost := round(original.seller_to_forwarder_cost * ratio, 2);
  child.target_sale_price := round(original.target_sale_price * ratio, 2);
  child.sale_price := round(original.sale_price * ratio, 2);
  child.selling_fees := round(original.selling_fees * ratio, 2);
  child.inbound_cost := 0;
  child.lot_shipping_cost := 0;
  child.purchase_price := child.base_purchase_price + child.seller_to_forwarder_cost;
  child.final_price := child.purchase_price;
  child.created_at := now(); child.updated_at := now();
  insert into public.inventory_items select child.*;

  -- Historical partial shipments keep whole physical quantities. Assign the nearest
  -- proportional quantity, bounded by each new row's physical capacity. Fees are
  -- split independently by the inventory quantity ratio, including cost-only rows.
  for allocation in select * from public.inventory_shipment_allocations where inventory_shipment_allocations.item_id=original.id order by shipment_id for update loop
    moved_quantity := greatest(0, allocation.quantity - (original.quantity-split_quantity),
      least(split_quantity, round(allocation.quantity * ratio)));
    moved_cost := round(allocation.allocated_cost * ratio, 2);
    tracked_inbound := tracked_inbound + allocation.allocated_cost;
    moved_inbound := moved_inbound + moved_cost;
    if moved_quantity > 0 or moved_cost > 0 then
      insert into public.inventory_shipment_allocations(shipment_id,item_id,quantity,allocated_cost)
      values(allocation.shipment_id,child.id,moved_quantity,moved_cost);
    end if;
    if moved_quantity = allocation.quantity and moved_cost = allocation.allocated_cost then
      delete from public.inventory_shipment_allocations where id=allocation.id;
    else
      update public.inventory_shipment_allocations set quantity=allocation.quantity-moved_quantity,
        allocated_cost=allocation.allocated_cost-moved_cost where id=allocation.id;
    end if;
  end loop;
  moved_inbound := moved_inbound + round(greatest(0,original.inbound_cost-tracked_inbound)*ratio,2);
  update public.inventory_items set quantity=original.quantity-split_quantity,
    base_purchase_price=original.base_purchase_price-child.base_purchase_price,
    seller_to_forwarder_cost=original.seller_to_forwarder_cost-child.seller_to_forwarder_cost,
    target_sale_price=original.target_sale_price-child.target_sale_price,
    sale_price=original.sale_price-child.sale_price,
    selling_fees=original.selling_fees-child.selling_fees,
    inbound_cost=original.inbound_cost-moved_inbound, updated_at=now()
  where id=original.id;
  update public.inventory_items set inbound_cost=moved_inbound, updated_at=now() where id=child.id;
  update public.inventory_items set
    purchase_price=base_purchase_price+seller_to_forwarder_cost+lot_shipping_cost+inbound_cost,
    final_price=base_purchase_price+seller_to_forwarder_cost+lot_shipping_cost+inbound_cost
  where id in (original.id,child.id);
  return public.inventory_workspace_snapshot();
end;
$$;

create or replace function public.save_inventory_lot_items(draft jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  lot public.inventory_lots%rowtype;
  row_data jsonb;
  existing public.inventory_items%rowtype;
  saved_id uuid;
  touched uuid[] := '{}';
  units integer := 0;
  cumulative integer := 0;
  qty integer;
  goods numeric := (draft->>'goods_total')::numeric;
  share numeric;
  removed jsonb;
  removed_ids uuid[] := '{}';
  shipment_totals jsonb;
  shipment_row jsonb;
  shipment_quantity numeric;
  shipment_cost numeric;
  total_inbound numeric;
  untracked_inbound numeric;
  entry record;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text, 0));
  select * into lot from public.inventory_lots where id=(draft->>'id')::uuid and user_id=auth.uid() for update;
  if not found then raise exception 'Lot not found'; end if;
  if lot.updated_at is distinct from (draft->>'updated_at')::timestamptz then raise exception 'Lot changed. Reload before editing.'; end if;
  if nullif(btrim(draft->>'name'),'') is null then raise exception 'Lot name required'; end if;
  if goods is null or goods < 0 or goods <> round(goods,2) then raise exception 'Invalid goods total'; end if;
  if jsonb_typeof(draft->'items') is distinct from 'array' then raise exception 'Items required'; end if;
  if jsonb_array_length(draft->'items')=0 then raise exception 'Keep at least one item'; end if;
  if jsonb_typeof(coalesce(draft->'removed_items','[]'::jsonb)) is distinct from 'array' then raise exception 'Invalid removed items'; end if;
  for removed in select value from jsonb_array_elements(coalesce(draft->'removed_items','[]'::jsonb)) loop
    select * into existing from public.inventory_items where id=(removed->>'id')::uuid and lot_id=lot.id and user_id=auth.uid() for update;
    if not found then raise exception 'Removed item not owned by this lot'; end if;
    if existing.updated_at is distinct from (removed->>'updated_at')::timestamptz then raise exception 'Item changed. Reload before removing it.'; end if;
    if existing.id=any(removed_ids) then raise exception 'Duplicate removed item'; end if;
    removed_ids := array_append(removed_ids,existing.id);
  end loop;
  -- Snapshot costs before removals cascade their allocation rows. Only this lot's
  -- share of each shipment is redistributed; all other inventory is untouched.
  select coalesce(jsonb_agg(t),'[]'::jsonb) into shipment_totals from (
    select a.shipment_id, sum(a.allocated_cost) as cost, sum(a.quantity) as quantity
    from public.inventory_shipment_allocations a
    join public.inventory_items i on i.id=a.item_id
    join public.inventory_shipments s on s.id=a.shipment_id
    where i.lot_id=lot.id and i.user_id=auth.uid() and s.user_id=auth.uid()
    group by a.shipment_id
  ) t;
  select coalesce(sum(inbound_cost),0) into total_inbound from public.inventory_items where lot_id=lot.id and user_id=auth.uid();
  select total_inbound-coalesce(sum((value->>'cost')::numeric),0) into untracked_inbound from jsonb_array_elements(shipment_totals);
  if untracked_inbound < 0 then raise exception 'Shipment costs are inconsistent. Reload before editing.'; end if;
  for row_data in select value from jsonb_array_elements(draft->'items') loop
    if (row_data->>'quantity')::numeric is null or (row_data->>'quantity')::numeric < 1
      or (row_data->>'quantity')::numeric <> trunc((row_data->>'quantity')::numeric) then raise exception 'Invalid quantity'; end if;
    units := units + (row_data->>'quantity')::integer;
    if nullif(row_data->>'id','') is not null then
      select * into existing from public.inventory_items where id=(row_data->>'id')::uuid and lot_id=lot.id and user_id=auth.uid() for update;
      if not found then raise exception 'Item not owned by this lot'; end if;
      if existing.updated_at is distinct from (row_data->>'updated_at')::timestamptz then raise exception 'Item changed. Reload before editing.'; end if;
    end if;
  end loop;
  for row_data in select value from jsonb_array_elements(draft->'items') loop
    qty := (row_data->>'quantity')::integer;
    share := (round(goods*100*(cumulative+qty)/units)-round(goods*100*cumulative/units))/100;
    cumulative := cumulative+qty;
    if nullif(btrim(row_data->>'name'),'') is null then raise exception 'Item name required'; end if;
    if nullif(row_data->>'id','') is not null then
      select * into existing from public.inventory_items where id=(row_data->>'id')::uuid and lot_id=lot.id and user_id=auth.uid() for update;
      if not found then raise exception 'Item not owned by this lot'; end if;
      if existing.id=any(touched) then raise exception 'Duplicate item'; end if;
      if existing.id=any(removed_ids) then raise exception 'Item cannot be kept and removed'; end if;
      saved_id := existing.id;
      update public.inventory_items set name=btrim(row_data->>'name'), quantity=qty,
        status=row_data->>'status', base_purchase_price=share, updated_at=now()
      where id=saved_id;
    else
      insert into public.inventory_items(user_id,lot_id,name,quantity,status,base_purchase_price,purchase_price,final_price,created_at)
      values(auth.uid(),lot.id,btrim(row_data->>'name'),qty,row_data->>'status',share,share,share,clock_timestamp()) returning id into saved_id;
    end if;
    if nullif(row_data->>'template_id','') is not null and not exists(
      select 1 from public.templates where id=(row_data->>'template_id')::uuid
    ) then raise exception 'Template not available'; end if;
    update public.inventory_items set
      item_type=case when row_data ? 'item_type' then nullif(row_data->>'item_type','') else item_type end,
      condition=case when row_data ? 'condition' then nullif(row_data->>'condition','') else condition end,
      notes=case when row_data ? 'notes' then nullif(row_data->>'notes','') else notes end,
      platforms=case when row_data ? 'platforms' then array(select jsonb_array_elements_text(row_data->'platforms')) else platforms end,
      platform=case when row_data ? 'platforms' then row_data->'platforms'->>0 else platform end,
      template_id=case when row_data ? 'template_id' then nullif(row_data->>'template_id','')::uuid else template_id end,
      purchase_date=case when row_data ? 'purchase_date' then nullif(row_data->>'purchase_date','')::date else purchase_date end,
      sale_date=case when row_data ? 'sale_date' then nullif(row_data->>'sale_date','')::date else sale_date end,
      target_sale_price=case when row_data ? 'target_sale_price' then nullif(row_data->>'target_sale_price','')::numeric else target_sale_price end,
      sale_price=case when row_data ? 'sale_price' then nullif(row_data->>'sale_price','')::numeric else sale_price end,
      selling_fees=case when row_data ? 'selling_fees' then coalesce(nullif(row_data->>'selling_fees','')::numeric,0) else selling_fees end,
      seller_to_forwarder_cost=case when row_data ? 'seller_to_forwarder_cost' then coalesce(nullif(row_data->>'seller_to_forwarder_cost','')::numeric,0) else seller_to_forwarder_cost end
    where id=saved_id;
    touched := array_append(touched,saved_id);
  end loop;
  if exists(select 1 from public.inventory_items where lot_id=lot.id and user_id=auth.uid() and not(id=any(touched)) and not(id=any(removed_ids))) then raise exception 'Confirm each removed item'; end if;
  delete from public.inventory_items where id=any(removed_ids) and lot_id=lot.id and user_id=auth.uid();

  cumulative := 0;
  for entry in select id,quantity from public.inventory_items where lot_id=lot.id and user_id=auth.uid() order by created_at,id loop
    share := (round(untracked_inbound*100*(cumulative+entry.quantity)/units)-round(untracked_inbound*100*cumulative/units))/100;
    update public.inventory_items set inbound_cost=share,updated_at=now() where id=entry.id;
    cumulative := cumulative+entry.quantity;
  end loop;
  for shipment_row in select value from jsonb_array_elements(shipment_totals) loop
    shipment_cost := (shipment_row->>'cost')::numeric;
    shipment_quantity := least((shipment_row->>'quantity')::numeric,units);
    delete from public.inventory_shipment_allocations a using public.inventory_items i
      where a.item_id=i.id and i.lot_id=lot.id and i.user_id=auth.uid() and a.shipment_id=(shipment_row->>'shipment_id')::uuid;
    cumulative := 0;
    for entry in select id,quantity from public.inventory_items where lot_id=lot.id and user_id=auth.uid() order by created_at,id loop
      share := (round(shipment_cost*100*(cumulative+entry.quantity)/units)-round(shipment_cost*100*cumulative/units))/100;
      qty := round(shipment_quantity*(cumulative+entry.quantity)/units)-round(shipment_quantity*cumulative/units);
      if qty>0 or share>0 then
        insert into public.inventory_shipment_allocations(shipment_id,item_id,quantity,allocated_cost)
        values((shipment_row->>'shipment_id')::uuid,entry.id,qty,share);
      end if;
      update public.inventory_items set inbound_cost=inbound_cost+share,updated_at=now() where id=entry.id;
      cumulative := cumulative+entry.quantity;
    end loop;
  end loop;
  -- Only the shipping field changes here: the existing trigger preserves goods costs.
  update public.inventory_lots set name=btrim(draft->>'name'), notes=nullif(draft->>'notes',''),
    status=coalesce(draft->>'status',lot.status),
    template_id=case when draft ? 'template_id' then nullif(draft->>'template_id','')::uuid else lot.template_id end,
    purchase_date=case when draft ? 'purchase_date' then nullif(draft->>'purchase_date','')::date else lot.purchase_date end,
    sale_date=case when draft ? 'sale_date' then nullif(draft->>'sale_date','')::date else lot.sale_date end,
    target_sale_price=case when draft ? 'target_sale_price' then nullif(draft->>'target_sale_price','')::numeric else lot.target_sale_price end,
    sale_price=case when draft ? 'sale_price' then nullif(draft->>'sale_price','')::numeric else lot.sale_price end,
    selling_fees=case when draft ? 'selling_fees' then coalesce(nullif(draft->>'selling_fees','')::numeric,0) else lot.selling_fees end,
    seller_to_forwarder_cost=(draft->>'shipping_total')::numeric, updated_at=now() where id=lot.id;
  perform public.recalculate_inventory_lot(lot.id);
  return public.inventory_workspace_snapshot();
end;
$$;

-- Split operations also adjust allocation quantities and costs; retain ownership checks.
drop policy if exists "Users can update shipment allocations" on public.inventory_shipment_allocations;
create policy "Users can update shipment allocations" on public.inventory_shipment_allocations for update to authenticated
using (exists(select 1 from public.inventory_shipments s where s.id=shipment_id and s.user_id=auth.uid())
  and exists(select 1 from public.inventory_items i where i.id=item_id and i.user_id=auth.uid()))
with check (exists(select 1 from public.inventory_shipments s where s.id=shipment_id and s.user_id=auth.uid())
  and exists(select 1 from public.inventory_items i where i.id=item_id and i.user_id=auth.uid()));
revoke all on function public.split_inventory_item(uuid,integer,text,timestamptz) from public;
revoke all on function public.save_inventory_lot_items(jsonb) from public;
grant execute on function public.split_inventory_item(uuid,integer,text,timestamptz) to authenticated;
grant execute on function public.save_inventory_lot_items(jsonb) to authenticated;
