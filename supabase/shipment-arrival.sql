-- Recording an import shipment means its goods have arrived: items and lots that
-- were "in transit" and travel in the new shipment move to "in stock".
--
-- Runs once per insert statement on the allocations, so save_inventory_shipment
-- returns a snapshot that already shows the new statuses. Quantity splits also copy
-- allocation rows; they are ignored because their shipment was created in an
-- earlier transaction (created_at = now() only matches the current transaction).
-- Run after inventory.sql. Safe to run more than once.

create or replace function public.mark_shipment_items_arrived()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.inventory_items i set status = 'in_stock', updated_at = now()
  from new_allocations a
  join public.inventory_shipments s on s.id = a.shipment_id
  where a.item_id = i.id
    and s.created_at = now()
    and i.user_id = s.user_id
    and i.status = 'in_transit';

  update public.inventory_lots l set status = 'in_stock', updated_at = now()
  where l.status = 'in_transit'
    and exists (
      select 1 from new_allocations a
      join public.inventory_shipments s on s.id = a.shipment_id
      join public.inventory_items i on i.id = a.item_id
      where i.lot_id = l.id and s.created_at = now() and l.user_id = s.user_id
    );
  return null;
end;
$$;

drop trigger if exists mark_shipment_items_arrived on public.inventory_shipment_allocations;
create trigger mark_shipment_items_arrived
after insert on public.inventory_shipment_allocations
referencing new table as new_allocations
for each statement execute function public.mark_shipment_items_arrived();
