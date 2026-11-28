-- Listing templates. Run FIRST on a new project (inventory.sql references this table).
-- Safe to run on an existing project: it only adds what is missing.
create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  title text not null default '',
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.templates enable row level security;

drop policy if exists "Users can view their templates" on public.templates;
create policy "Users can view their templates"
on public.templates for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create their templates" on public.templates;
create policy "Users can create their templates"
on public.templates for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their templates" on public.templates;
create policy "Users can update their templates"
on public.templates for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their templates" on public.templates;
create policy "Users can delete their templates"
on public.templates for delete to authenticated
using (auth.uid() = user_id);

create index if not exists templates_user_id_idx on public.templates(user_id, updated_at desc);

-- Keeps updated_at accurate on every edit (the template card shows it).
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_updated_at() from public;

drop trigger if exists templates_touch_updated_at on public.templates;
create trigger templates_touch_updated_at
  before update on public.templates
  for each row execute function public.touch_updated_at();

do $$
begin
  if to_regclass('public.cross_variables') is not null then
    drop trigger if exists cross_variables_touch_updated_at on public.cross_variables;
    create trigger cross_variables_touch_updated_at
      before update on public.cross_variables
      for each row execute function public.touch_updated_at();
  end if;
end;
$$;
