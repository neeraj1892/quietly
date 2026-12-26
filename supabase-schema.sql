-- Quietly: one private encrypted vault per authenticated account.
-- Run this once in Supabase Dashboard -> SQL Editor.

create table if not exists public.quietly_vaults (
  user_id uuid primary key references auth.users (id) on delete cascade,
  vault jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.quietly_vaults enable row level security;

-- The browser app uses only the publishable/anon key. RLS makes the signed-in
-- account the only account that can access its row.
revoke all on public.quietly_vaults from anon, public;
grant select, insert, update, delete on public.quietly_vaults to authenticated;

-- Timestamp is assigned by Postgres, not by a device clock.
create or replace function public.quietly_set_vault_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists quietly_vault_updated_at on public.quietly_vaults;
create trigger quietly_vault_updated_at
  before insert or update on public.quietly_vaults
  for each row execute function public.quietly_set_vault_updated_at();

drop policy if exists "Read own Quietly vault" on public.quietly_vaults;
create policy "Read own Quietly vault"
  on public.quietly_vaults for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Create own Quietly vault" on public.quietly_vaults;
create policy "Create own Quietly vault"
  on public.quietly_vaults for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Update own Quietly vault" on public.quietly_vaults;
create policy "Update own Quietly vault"
  on public.quietly_vaults for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Delete own Quietly vault" on public.quietly_vaults;
create policy "Delete own Quietly vault"
  on public.quietly_vaults for delete to authenticated
  using ((select auth.uid()) = user_id);
