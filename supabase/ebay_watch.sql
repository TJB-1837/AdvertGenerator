-- eBay Watch: saved eBay.com searches checked by a background job, the listings
-- they detected, and how each seller wants to be notified.
--
-- Run after supabase/inventory.sql (watch_items can point at an inventory item).
-- Safe to re-run. The scheduler lives in supabase/ebay_watch_cron.sql.
--
-- Who writes what:
--   * Sellers (role authenticated, through RLS) manage their searches and settings
--     and change the status of detected listings. Column grants stop them from
--     touching the fields the job maintains (baseline, schedule, errors...).
--   * The job (role service_role, server-side only) claims due searches, inserts
--     listings and records notifications through the security definer functions
--     below, which sellers cannot execute.

/* ---------- Per-user limits (a future paid plan only changes these values) ---------- */

create table if not exists public.watch_user_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  max_active_searches integer not null check (max_active_searches between 0 and 100),
  min_interval_minutes integer not null check (min_interval_minutes in (3, 5, 10, 15, 30, 60)),
  updated_at timestamptz not null default now()
);

alter table public.watch_user_limits enable row level security;
revoke all on public.watch_user_limits from anon, authenticated;
grant select on public.watch_user_limits to authenticated;

drop policy if exists "Users can view their watch limits" on public.watch_user_limits;
create policy "Users can view their watch limits"
on public.watch_user_limits for select
using (auth.uid() = user_id);

-- Free plan defaults apply when a user has no row.
create or replace function public.watch_limits_for(p_user_id uuid)
returns table (max_active_searches integer, min_interval_minutes integer)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(l.max_active_searches, 3), coalesce(l.min_interval_minutes, 3)
  from (select 1) as defaults
  left join public.watch_user_limits l on l.user_id = p_user_id
$$;

/* ---------- Settings: delivery location and notification channels ---------- */

create table if not exists public.watch_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- Only the country and postal code: eBay needs nothing more to estimate shipping.
  delivery_country text check (delivery_country ~ '^[A-Z]{2}$'),
  delivery_postal_code text check (char_length(delivery_postal_code) <= 12),
  delivery_is_forwarder boolean not null default false,
  telegram_enabled boolean not null default false,
  push_enabled boolean not null default false,
  email_enabled boolean not null default false,
  -- Maintained by the server.
  telegram_chat_id text,
  telegram_linked_at timestamptz,
  telegram_link_code text unique,
  telegram_link_expires_at timestamptz,
  last_test_notification_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.watch_settings enable row level security;
revoke all on public.watch_settings from anon, authenticated;
grant select on public.watch_settings to authenticated;
-- email_enabled stays server-side until the email channel ships.
grant update (delivery_country, delivery_postal_code, delivery_is_forwarder, telegram_enabled, push_enabled)
  on public.watch_settings to authenticated;

drop policy if exists "Users can view their watch settings" on public.watch_settings;
create policy "Users can view their watch settings"
on public.watch_settings for select
using (auth.uid() = user_id);

drop policy if exists "Users can update their watch settings" on public.watch_settings;
create policy "Users can update their watch settings"
on public.watch_settings for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create or replace function public.watch_settings_before_update()
returns trigger
language plpgsql
as $$
begin
  new.delivery_postal_code := nullif(upper(btrim(new.delivery_postal_code)), '');
  if new.delivery_country is null then
    new.delivery_postal_code := null;
  end if;
  -- Telegram can only be switched on once a chat is linked.
  if new.telegram_chat_id is null then
    new.telegram_enabled := false;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists watch_settings_before_update on public.watch_settings;
create trigger watch_settings_before_update
before update on public.watch_settings
for each row execute function public.watch_settings_before_update();

-- Returns the caller's settings, creating the row with defaults the first time.
create or replace function public.ensure_watch_settings()
returns public.watch_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.watch_settings;
begin
  if auth.uid() is null then
    raise exception 'Sign in to use eBay Watch.';
  end if;
  insert into public.watch_settings (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select * into result from public.watch_settings where user_id = auth.uid();
  return result;
end;
$$;

/* ---------- Saved searches ---------- */

create table if not exists public.watch_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- eBay limits the q parameter to 100 characters.
  keywords text not null check (char_length(keywords) between 2 and 100),
  excluded_words text[] not null default '{}' check (cardinality(excluded_words) <= 30),
  -- Amounts in US dollars: every search runs on eBay.com.
  min_price numeric(12, 2) check (min_price >= 0),
  max_price numeric(12, 2) check (max_price >= 0),
  condition text not null default 'any' check (condition in ('any', 'new', 'used')),
  buying_option text not null default 'any' check (buying_option in ('any', 'fixed_price', 'auction')),
  check_interval_minutes integer not null default 3 check (check_interval_minutes in (3, 5, 10, 15, 30, 60)),
  is_active boolean not null default true,
  notify boolean not null default true,
  -- eBay also matches descriptions: by default every keyword must be in the title.
  title_must_match boolean not null default true,
  -- Maintained by the server. watch_since is the creation, last criteria change or
  -- reactivation: listings created before it never trigger a notification.
  watch_since timestamptz not null default now(),
  -- Null until the first check, which records existing listings silently.
  baseline_at timestamptz,
  next_check_at timestamptz not null default now(),
  last_checked_at timestamptz,
  last_error text,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint watch_searches_price_range check (min_price is null or max_price is null or min_price <= max_price)
);

-- Added after the first release: existing installations get the column here.
alter table public.watch_searches add column if not exists title_must_match boolean not null default true;

create index if not exists watch_searches_user_id_idx on public.watch_searches(user_id);
create index if not exists watch_searches_due_idx on public.watch_searches(next_check_at) where is_active;

alter table public.watch_searches enable row level security;
revoke all on public.watch_searches from anon, authenticated;
grant select, delete on public.watch_searches to authenticated;
grant insert (user_id, name, keywords, excluded_words, min_price, max_price, condition, buying_option, check_interval_minutes, is_active, notify, title_must_match)
  on public.watch_searches to authenticated;
grant update (name, keywords, excluded_words, min_price, max_price, condition, buying_option, check_interval_minutes, is_active, notify, title_must_match)
  on public.watch_searches to authenticated;

drop policy if exists "Users can view their watch searches" on public.watch_searches;
create policy "Users can view their watch searches"
on public.watch_searches for select
using (auth.uid() = user_id);

drop policy if exists "Users can create their watch searches" on public.watch_searches;
create policy "Users can create their watch searches"
on public.watch_searches for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update their watch searches" on public.watch_searches;
create policy "Users can update their watch searches"
on public.watch_searches for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their watch searches" on public.watch_searches;
create policy "Users can delete their watch searches"
on public.watch_searches for delete
using (auth.uid() = user_id);

-- Normalises input, enforces plan limits and restarts the silent first check when
-- the criteria change or a paused search is resumed (no burst of old listings).
create or replace function public.watch_searches_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  limits record;
  active_count integer;
begin
  new.name := btrim(new.name);
  new.keywords := regexp_replace(btrim(new.keywords), '\s+', ' ', 'g');
  new.excluded_words := coalesce(
    (
      select array_agg(word order by first_position)
      from (
        select lower(btrim(raw)) as word, min(position) as first_position
        from unnest(coalesce(new.excluded_words, '{}')) with ordinality as entries(raw, position)
        where btrim(raw) <> ''
        group by lower(btrim(raw))
      ) as words
    ),
    '{}'
  );

  if tg_op = 'UPDATE' then
    if new.keywords is distinct from old.keywords
      or new.excluded_words is distinct from old.excluded_words
      or new.min_price is distinct from old.min_price
      or new.max_price is distinct from old.max_price
      or new.condition is distinct from old.condition
      or new.buying_option is distinct from old.buying_option
      or new.title_must_match is distinct from old.title_must_match
      or (new.is_active and not old.is_active) then
      new.watch_since := now();
      new.baseline_at := null;
      new.next_check_at := now();
      new.consecutive_failures := 0;
      new.last_error := null;
    elsif new.check_interval_minutes <> old.check_interval_minutes then
      new.next_check_at := least(
        new.next_check_at,
        coalesce(new.last_checked_at, now()) + make_interval(mins => new.check_interval_minutes)
      );
    end if;
    if row(new.name, new.keywords, new.excluded_words, new.min_price, new.max_price, new.condition,
           new.buying_option, new.check_interval_minutes, new.is_active, new.notify, new.title_must_match)
       is distinct from
       row(old.name, old.keywords, old.excluded_words, old.min_price, old.max_price, old.condition,
           old.buying_option, old.check_interval_minutes, old.is_active, old.notify, old.title_must_match) then
      new.updated_at := now();
    end if;
  end if;

  if new.is_active and (tg_op = 'INSERT' or not old.is_active or new.check_interval_minutes <> old.check_interval_minutes) then
    select * into limits from public.watch_limits_for(new.user_id);
    if new.check_interval_minutes < limits.min_interval_minutes then
      raise exception 'Your plan checks searches at most every % minutes.', limits.min_interval_minutes;
    end if;
    if tg_op = 'INSERT' or not old.is_active then
      -- Serialises activations of one user so two tabs cannot exceed the limit.
      perform pg_advisory_xact_lock(hashtext('watch_searches:' || new.user_id::text));
      select count(*) into active_count
      from public.watch_searches
      where user_id = new.user_id and is_active and id <> new.id;
      if active_count >= limits.max_active_searches then
        raise exception 'You can watch up to % searches at the same time. Pause one before activating another.', limits.max_active_searches;
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists watch_searches_before_write on public.watch_searches;
create trigger watch_searches_before_write
before insert or update on public.watch_searches
for each row execute function public.watch_searches_before_write();

/* ---------- Detected listings ---------- */

create table if not exists public.watch_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  search_id uuid not null references public.watch_searches(id) on delete cascade,
  ebay_item_id text not null,
  title text not null,
  price numeric(12, 2),
  currency text,
  shipping_cost numeric(12, 2),
  image_url text,
  item_url text not null,
  condition text,
  buying_options text[] not null default '{}',
  listed_at timestamptz,
  auction_end_at timestamptz,
  -- baseline: found by the silent first check, hidden from the feed.
  status text not null default 'new' check (status in ('baseline', 'new', 'ignored', 'added')),
  first_seen_at timestamptz not null default now(),
  -- Set once the notification step handled the listing (sent, or nothing to send).
  notified_at timestamptz,
  notify_attempts integer not null default 0,
  inventory_item_id uuid references public.inventory_items(id) on delete set null,
  unique (search_id, ebay_item_id)
);

create index if not exists watch_items_feed_idx on public.watch_items(user_id, status, first_seen_at desc);
create index if not exists watch_items_pending_idx on public.watch_items(first_seen_at)
  where status = 'new' and notified_at is null;

alter table public.watch_items enable row level security;
revoke all on public.watch_items from anon, authenticated;
grant select on public.watch_items to authenticated;
grant update (status, inventory_item_id) on public.watch_items to authenticated;

drop policy if exists "Users can view their watch items" on public.watch_items;
create policy "Users can view their watch items"
on public.watch_items for select
using (auth.uid() = user_id);

drop policy if exists "Users can update their watch items" on public.watch_items;
create policy "Users can update their watch items"
on public.watch_items for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create or replace function public.watch_items_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.inventory_item_id is not null
    and new.inventory_item_id is distinct from old.inventory_item_id
    and not exists (
      select 1 from public.inventory_items where id = new.inventory_item_id and user_id = new.user_id
    ) then
    raise exception 'This inventory item does not exist.';
  end if;
  return new;
end;
$$;

drop trigger if exists watch_items_before_update on public.watch_items;
create trigger watch_items_before_update
before update on public.watch_items
for each row execute function public.watch_items_before_update();

/* ---------- Web Push subscriptions (one per browser or device) ---------- */

create table if not exists public.watch_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);

create index if not exists watch_push_subscriptions_user_id_idx on public.watch_push_subscriptions(user_id);

alter table public.watch_push_subscriptions enable row level security;
revoke all on public.watch_push_subscriptions from anon, authenticated;
grant select, delete on public.watch_push_subscriptions to authenticated;

drop policy if exists "Users can view their push subscriptions" on public.watch_push_subscriptions;
create policy "Users can view their push subscriptions"
on public.watch_push_subscriptions for select
using (auth.uid() = user_id);

drop policy if exists "Users can delete their push subscriptions" on public.watch_push_subscriptions;
create policy "Users can delete their push subscriptions"
on public.watch_push_subscriptions for delete
using (auth.uid() = user_id);

-- A browser has one endpoint: when another account signs in on it, the
-- subscription moves to that account instead of failing on the unique endpoint.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns public.watch_push_subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.watch_push_subscriptions;
begin
  if auth.uid() is null then
    raise exception 'Sign in to enable notifications.';
  end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'This browser returned an invalid notification subscription.';
  end if;
  insert into public.watch_push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now()
  returning * into result;
  return result;
end;
$$;

/* ---------- Telegram linking ---------- */

-- One-time code for t.me/<bot>?start=<code>, valid 15 minutes.
create or replace function public.create_telegram_link_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  code text := replace(gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then
    raise exception 'Sign in to connect Telegram.';
  end if;
  insert into public.watch_settings (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  update public.watch_settings
  set telegram_link_code = code, telegram_link_expires_at = now() + interval '15 minutes'
  where user_id = auth.uid();
  return code;
end;
$$;

create or replace function public.disconnect_telegram()
returns void
language sql
security definer
set search_path = public
as $$
  update public.watch_settings
  set telegram_chat_id = null, telegram_linked_at = null, telegram_enabled = false,
      telegram_link_code = null, telegram_link_expires_at = null
  where user_id = auth.uid()
$$;

-- Called by the bot webhook (service role) when a seller opens the start link.
create or replace function public.link_telegram_chat(p_code text, p_chat_id text)
returns uuid
language sql
security definer
set search_path = public
as $$
  update public.watch_settings
  set telegram_chat_id = p_chat_id, telegram_linked_at = now(), telegram_enabled = true,
      telegram_link_code = null, telegram_link_expires_at = null
  where telegram_link_code = p_code and telegram_link_expires_at > now()
  returning user_id
$$;

/* ---------- Job state (service role only: no policy, no grant) ---------- */

create table if not exists public.ebay_api_state (
  id boolean primary key default true check (id),
  access_token text,
  token_expires_at timestamptz,
  -- Set after eBay answers 429: no call is made before this time.
  blocked_until timestamptz,
  -- Ratio by which intervals are stretched to stay within the daily call budget.
  load_factor numeric(8, 2) not null default 1,
  updated_at timestamptz not null default now()
);

insert into public.ebay_api_state (id) values (true) on conflict (id) do nothing;

create table if not exists public.ebay_api_usage (
  day date primary key,
  calls integer not null default 0
);

alter table public.ebay_api_state enable row level security;
alter table public.ebay_api_usage enable row level security;
revoke all on public.ebay_api_state, public.ebay_api_usage from anon, authenticated;

/* ---------- Job functions ---------- */

-- Two searches with the same fingerprint return the same eBay results: one call serves both.
create or replace function public.watch_fingerprint(
  p_user_id uuid, p_keywords text, p_min_price numeric, p_max_price numeric, p_condition text, p_buying_option text
)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select md5(concat_ws('|', lower(p_keywords), coalesce(p_min_price::text, ''), coalesce(p_max_price::text, ''),
    p_condition, p_buying_option, coalesce(s.delivery_country, ''), coalesce(s.delivery_postal_code, '')))
  from (select 1) as defaults
  left join public.watch_settings s on s.user_id = p_user_id
$$;

-- Claims due searches, plus active searches sharing their fingerprint so a single
-- eBay call serves them all, and leases them so overlapping runs never collide.
create or replace function public.claim_due_watch_searches(p_limit integer default 20, p_lease_seconds integer default 300)
returns setof jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select s.id
    from public.watch_searches s
    where s.is_active and s.next_check_at <= now()
    order by s.next_check_at
    limit greatest(p_limit, 1)
    for update skip locked
  ),
  due_fingerprints as (
    select distinct public.watch_fingerprint(s.user_id, s.keywords, s.min_price, s.max_price, s.condition, s.buying_option) as fingerprint
    from public.watch_searches s
    join due on due.id = s.id
  ),
  picked as (
    select s.id
    from public.watch_searches s
    where s.is_active
      and (
        s.id in (select id from due)
        or public.watch_fingerprint(s.user_id, s.keywords, s.min_price, s.max_price, s.condition, s.buying_option)
          in (select fingerprint from due_fingerprints)
      )
    for update skip locked
  ),
  claimed as (
    update public.watch_searches s
    set next_check_at = now() + make_interval(secs => p_lease_seconds)
    from picked
    where s.id = picked.id
    returning s.*
  )
  select to_jsonb(c) || jsonb_build_object(
    'fingerprint', public.watch_fingerprint(c.user_id, c.keywords, c.min_price, c.max_price, c.condition, c.buying_option),
    'delivery', jsonb_build_object(
      'country', ws.delivery_country,
      'postal_code', ws.delivery_postal_code,
      'is_forwarder', coalesce(ws.delivery_is_forwarder, false)
    )
  )
  from claimed c
  left join public.watch_settings ws on ws.user_id = c.user_id;
end;
$$;

-- eBay calls the active searches need per day at their chosen frequency.
create or replace function public.watch_planned_daily_calls()
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(1440.0 / fastest), 0)
  from (
    select min(check_interval_minutes) as fastest
    from public.watch_searches
    where is_active
    group by public.watch_fingerprint(user_id, keywords, min_price, max_price, condition, buying_option)
  ) as groups
$$;

-- Atomic daily counter; returns today's total (UTC days, like eBay quotas).
create or replace function public.record_ebay_calls(p_count integer default 1)
returns integer
language sql
security definer
set search_path = public
as $$
  insert into public.ebay_api_usage as usage (day, calls)
  values ((now() at time zone 'utc')::date, greatest(p_count, 0))
  on conflict (day) do update set calls = usage.calls + excluded.calls
  returning calls
$$;

-- Inserts listings, skipping those already seen by this search, and returns only the
-- new rows. Does nothing if the search was paused or its criteria changed meanwhile.
create or replace function public.insert_watch_items(p_search_id uuid, p_watch_since timestamptz, p_status text, p_items jsonb)
returns setof public.watch_items
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('baseline', 'new') then
    raise exception 'Invalid status %', p_status;
  end if;
  return query
  with inserted as (
  insert into public.watch_items (
    user_id, search_id, ebay_item_id, title, price, currency, shipping_cost, image_url, item_url,
    condition, buying_options, listed_at, auction_end_at, status, notified_at
  )
  select s.user_id, s.id, i.ebay_item_id, left(i.title, 300), i.price, i.currency, i.shipping_cost,
    i.image_url, i.item_url, i.condition, coalesce(i.buying_options, '{}'), i.listed_at, i.auction_end_at,
    p_status, case when p_status = 'baseline' then now() end
  from public.watch_searches s
  cross join jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(
    ebay_item_id text, title text, price numeric, currency text, shipping_cost numeric, image_url text,
    item_url text, condition text, buying_options text[], listed_at timestamptz, auction_end_at timestamptz
  )
  where s.id = p_search_id and s.is_active and s.watch_since = p_watch_since
    and i.ebay_item_id is not null and i.title is not null and i.item_url is not null
  on conflict (search_id, ebay_item_id) do nothing
  returning *
  )
  select * from inserted;
end;
$$;

-- Records the outcome of a notification run in one statement.
create or replace function public.finish_watch_notifications(p_handled uuid[], p_failed uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update public.watch_items set notified_at = now() where id = any(coalesce(p_handled, '{}'));
  update public.watch_items set notify_attempts = notify_attempts + 1 where id = any(coalesce(p_failed, '{}'));
$$;

-- Daily clean-up: hidden rows only need to live long enough to avoid duplicates.
create or replace function public.purge_watch_items(p_days integer default 60)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.watch_items
  where status in ('baseline', 'ignored') and first_seen_at < now() - make_interval(days => p_days);
  get diagnostics removed = row_count;
  delete from public.ebay_api_usage where day < (now() at time zone 'utc')::date - 30;
  return removed;
end;
$$;

-- What the Watch page shows about limits and the shared eBay budget.
create or replace function public.watch_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'max_active_searches', l.max_active_searches,
    'min_interval_minutes', l.min_interval_minutes,
    'load_factor', coalesce(st.load_factor, 1),
    'paused_until', case when st.blocked_until > now() then st.blocked_until end
  )
  from public.watch_limits_for(auth.uid()) l
  left join public.ebay_api_state st on st.id
$$;

/* ---------- Function permissions ---------- */

revoke all on function public.watch_limits_for(uuid) from public, anon, authenticated;
revoke all on function public.watch_fingerprint(uuid, text, numeric, numeric, text, text) from public, anon, authenticated;
revoke all on function public.claim_due_watch_searches(integer, integer) from public, anon, authenticated;
revoke all on function public.watch_planned_daily_calls() from public, anon, authenticated;
revoke all on function public.record_ebay_calls(integer) from public, anon, authenticated;
revoke all on function public.insert_watch_items(uuid, timestamptz, text, jsonb) from public, anon, authenticated;
revoke all on function public.finish_watch_notifications(uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.purge_watch_items(integer) from public, anon, authenticated;
revoke all on function public.link_telegram_chat(text, text) from public, anon, authenticated;
revoke all on function public.ensure_watch_settings() from public, anon;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.create_telegram_link_code() from public, anon;
revoke all on function public.disconnect_telegram() from public, anon;
revoke all on function public.watch_status() from public, anon;

grant execute on function public.ensure_watch_settings() to authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.create_telegram_link_code() to authenticated;
grant execute on function public.disconnect_telegram() to authenticated;
grant execute on function public.watch_status() to authenticated;

grant execute on function public.watch_limits_for(uuid) to service_role;
grant execute on function public.watch_fingerprint(uuid, text, numeric, numeric, text, text) to service_role;
grant execute on function public.claim_due_watch_searches(integer, integer) to service_role;
grant execute on function public.watch_planned_daily_calls() to service_role;
grant execute on function public.record_ebay_calls(integer) to service_role;
grant execute on function public.insert_watch_items(uuid, timestamptz, text, jsonb) to service_role;
grant execute on function public.finish_watch_notifications(uuid[], uuid[]) to service_role;
grant execute on function public.purge_watch_items(integer) to service_role;
grant execute on function public.link_telegram_chat(text, text) to service_role;
