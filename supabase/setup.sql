-- 2027 Social Plans app: Supabase schema. Same project as the Chores app (same sign-in). All tables are prefixed social_plans_,
-- so nothing else is touched. Safe to run again (idempotent). Every row belongs to one user (owner_id = auth.uid());
-- row-level security lets only the owner read or write it, and the anon (logged-out) role has no access at all.
-- The app also adds the 12 months of 2027 the first time a new account signs in.
create extension if not exists pgcrypto;

-- "2027 Monthly" tab: one row per month. Two ticks (meal out, cinema trip), each with an optional date and short note.
create table if not exists public.social_plans_monthly (
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year         smallint not null check (year between 2000 and 2100),
  month        smallint not null check (month between 1 and 12),
  meal_done    boolean not null default false,
  meal_date    date,
  meal_note    text check (meal_note is null or length(meal_note) <= 300),
  cinema_done  boolean not null default false,
  cinema_date  date,
  cinema_note  text check (cinema_note is null or length(cinema_note) <= 300),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (owner_id, year, month)
);

-- "Friends" tab: catch-up list. circle = 'closer' (monthly) or 'wider' (quarterly).
create table if not exists public.social_plans_friends (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name            text not null check (length(btrim(name)) between 1 and 120),
  circle          text not null default 'closer' check (circle in ('closer', 'wider')),
  last_caught_up  date,
  note            text check (note is null or length(note) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists social_plans_friends_owner_idx on public.social_plans_friends (owner_id, circle);

-- updated_at
create or replace function public.social_plans_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- Row-level security: owner only
do $$
declare t text;
begin
  foreach t in array array['social_plans_monthly','social_plans_friends'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.social_plans_touch()', t || '_touch', t);
    execute format('drop policy if exists "owner select" on public.%I', t);
    execute format('drop policy if exists "owner insert" on public.%I', t);
    execute format('drop policy if exists "owner update" on public.%I', t);
    execute format('drop policy if exists "owner delete" on public.%I', t);
    execute format('create policy "owner select" on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "owner update" on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "owner delete" on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
  end loop;
end $$;
-- the trigger function is only for triggers, not something the API should expose
revoke execute on function public.social_plans_touch() from public, anon, authenticated;

-- live updates between devices (ignore if already added)
do $$
declare t text;
begin
  foreach t in array array['social_plans_monthly','social_plans_friends'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null; end;
  end loop;
end $$;

-- Starting rows: the 12 months of 2027 for the owner (looked up from the personal care / car tables).
-- Only fills months that are missing, so running it again never changes anything already ticked or noted.
insert into public.social_plans_monthly (owner_id, year, month)
select o.owner_id, 2027, m
from (select distinct owner_id from public.personal_care_daily_items
      union select distinct owner_id from public.car_items) o
cross join generate_series(1, 12) as m
on conflict (owner_id, year, month) do nothing;

-- social_plans_friends starts empty on purpose.

-- Optional "Recipes" tab: a relaxed hobby log of cooking and baking. Starts empty on purpose.
create table if not exists public.social_plans_recipes (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  made_on     date not null default ((now() at time zone 'Europe/Dublin')::date),
  name        text not null check (length(btrim(name)) between 1 and 120),
  kind        text not null default 'cooking' check (kind in ('cooking', 'baking')),
  note        text check (note is null or length(note) <= 1000),
  make_again  boolean,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists social_plans_recipes_owner_idx on public.social_plans_recipes (owner_id);

alter table public.social_plans_recipes enable row level security;
drop trigger if exists social_plans_recipes_touch on public.social_plans_recipes;
create trigger social_plans_recipes_touch before update on public.social_plans_recipes
  for each row execute function public.social_plans_touch();

drop policy if exists "owner select" on public.social_plans_recipes;
drop policy if exists "owner insert" on public.social_plans_recipes;
drop policy if exists "owner update" on public.social_plans_recipes;
drop policy if exists "owner delete" on public.social_plans_recipes;
create policy "owner select" on public.social_plans_recipes for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner insert" on public.social_plans_recipes for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "owner update" on public.social_plans_recipes for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner delete" on public.social_plans_recipes for delete to authenticated using (owner_id = (select auth.uid()));

revoke all on public.social_plans_recipes from public, anon, authenticated;
grant select, insert, update, delete on public.social_plans_recipes to authenticated;
grant all on public.social_plans_recipes to service_role;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'social_plans_recipes') then
    alter publication supabase_realtime add table public.social_plans_recipes;
  end if;
end $$;

notify pgrst, 'reload schema';
