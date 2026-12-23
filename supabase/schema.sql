-- AniSwipe, Phase 1. Paste into Supabase Dashboard > SQL Editor and click Run.
-- Safe to run more than once.

-- ---------- Tables ----------

create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  username        text,
  avatar_url      text,
  -- "Reset swipe history" sets this. Older skips are ignored by the app but
  -- stay in swipe_events as training data.
  swipes_reset_at timestamptz,
  created_at      timestamptz not null default now()
);

create table if not exists public.user_anime_list (
  user_id    uuid not null references auth.users (id) on delete cascade,
  anime_id   int  not null,
  anime_data jsonb not null,
  status     text not null check (status in ('Completed', 'Watching', 'Plan to Watch', 'Dropped')),
  progress   int  not null default 0 check (progress >= 0),
  rating     int  not null default 0 check (rating between 0 and 10),
  updated_at timestamptz not null default now(),
  primary key (user_id, anime_id)
);

create table if not exists public.swipe_events (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  anime_id   int  not null,
  genres     text[] not null default '{}',
  tags       text[] not null default '{}',
  action     text not null check (action in ('watched', 'skip', 'refresh')),
  dwell_ms   int,  -- NULL = imported from a logged-out session, timing unknown
  created_at timestamptz not null default now()
);

create index if not exists swipe_events_user_time on public.swipe_events (user_id, created_at);

-- ---------- Data API access ----------
-- Supabase no longer grants this automatically for new tables.
-- Only signed-in users get access; RLS below limits them to their own rows.

revoke all on public.profiles, public.user_anime_list, public.swipe_events from anon;
grant select, insert, update, delete
  on public.profiles, public.user_anime_list, public.swipe_events to authenticated;
grant usage, select on sequence public.swipe_events_id_seq to authenticated;

-- ---------- Row Level Security ----------

alter table public.profiles        enable row level security;
alter table public.user_anime_list enable row level security;
alter table public.swipe_events    enable row level security;

do $$
declare
  t record;
  own text;
begin
  for t in select * from (values
    ('profiles', 'id'), ('user_anime_list', 'user_id'), ('swipe_events', 'user_id')
  ) as v(tbl, col)
  loop
    own := format('(select auth.uid()) = %I', t.col);
    execute format('drop policy if exists "own select" on public.%I', t.tbl);
    execute format('drop policy if exists "own insert" on public.%I', t.tbl);
    execute format('drop policy if exists "own update" on public.%I', t.tbl);
    execute format('drop policy if exists "own delete" on public.%I', t.tbl);
    execute format('create policy "own select" on public.%I for select to authenticated using (%s)', t.tbl, own);
    execute format('create policy "own insert" on public.%I for insert to authenticated with check (%s)', t.tbl, own);
    execute format('create policy "own update" on public.%I for update to authenticated using (%s) with check (%s)', t.tbl, own, own);
    execute format('create policy "own delete" on public.%I for delete to authenticated using (%s)', t.tbl, own);
  end loop;
end $$;

-- ---------- Auto-create a profile on sign up ----------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, avatar_url)
  values (new.id, new.raw_user_meta_data ->> 'username', new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users created before this script ran.
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;
