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
