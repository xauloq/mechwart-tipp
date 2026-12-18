-- =====================================================================
--  MECHWART – a bajnoki CS2-meccsek automatikus kezelése a szerveren
--  • a jóváhagyott időpont előtt a meccs magától betöltődik (a „scrim” Edge Function végzi)
--  • a MatchZy eseménynaplóból élő állás, a meccs végén automatikus eredmény
--  • meccs után a statisztika magától bekerül
--  Futtatás: Supabase → SQL Editor → az egész fájl → Run. Többször is lefuttatható.
--  Az automatika KIKAPCSOLVA indul; bekapcsolni a szervezői felületen lehet (Szervezés → Bajnokság).
-- =====================================================================

-- ---------- beállítások (egy sor) ----------
create table if not exists public.cs_auto (
  id          int primary key default 1 check (id = 1),
  enabled     boolean not null default false,   -- meccsek automatikus betöltése
  auto_result boolean not null default true,    -- eredmény beírása a meccs végén
  auto_stats  boolean not null default true,    -- statisztika letöltése a meccs után
  prep_min    int not null default 10 check (prep_min between 3 and 60),
  updated_at  timestamptz not null default now()
);
insert into public.cs_auto (id) values (1) on conflict (id) do nothing;

-- ---------- élő állapot meccsenként (nyilvános: ebből jön az élő állás) ----------
create table if not exists public.cs_live (
  match_id    text primary key references public.matches(id) on delete cascade,
  status      text not null default 'betoltve' check (status in ('betoltve','elo','vege','hiba')),
  map         text,
  map_number  int not null default 0,
  round       int not null default 0,
  score1      int not null default 0,          -- az aktuális pálya körei
  score2      int not null default 0,
  series1     int not null default 0,          -- megnyert pályák (Bo3/Bo5)
  series2     int not null default 0,
  maps        jsonb not null default '[]'::jsonb,   -- [{ "n":0, "map":"de_mirage", "s1":13, "s2":7 }]
  loaded_at   timestamptz,
  live_at     timestamptz,
  finished_at timestamptz,
  result_at   timestamptz,
  stats_at    timestamptz,
  stats_tries int not null default 0,
  last_error  text,
  updated_at  timestamptz not null default now()
);

-- ---------- titkok (csak az Edge Function látja) ----------
create table if not exists public.cs_secrets (
  match_id   text primary key references public.matches(id) on delete cascade,
  mz_id      int not null unique check (mz_id between 1 and 89999),   -- a MatchZy meccs-ID (a scrimek 90000 felett)
  load_token text not null default replace(gen_random_uuid()::text, '-', '')
);

-- ---------- eseménynapló (hibakereséshez, csak szervezőknek) ----------
create table if not exists public.cs_events (
  id       bigint generated always as identity primary key,
  match_id text,
  event    text,
  body     jsonb,
  at       timestamptz not null default now()
);
create index if not exists cs_events_match on public.cs_events (match_id, id desc);

-- ---------- jogosultságok ----------
alter table public.cs_auto    enable row level security;
alter table public.cs_live    enable row level security;
alter table public.cs_secrets enable row level security;
alter table public.cs_events  enable row level security;

revoke all on public.cs_secrets from anon, authenticated;
revoke all on public.cs_events  from anon, authenticated;
revoke all on public.cs_live    from anon, authenticated;
revoke all on public.cs_auto    from anon, authenticated;
grant select on public.cs_live to anon, authenticated;
grant select on public.cs_events to authenticated;
grant select, update on public.cs_auto to authenticated;

drop policy if exists cs_live_read on public.cs_live;
create policy cs_live_read on public.cs_live for select to anon, authenticated using (true);

drop policy if exists cs_events_admin on public.cs_events;
create policy cs_events_admin on public.cs_events for select to authenticated using ((select private.is_admin()));

drop policy if exists cs_auto_admin_read on public.cs_auto;
create policy cs_auto_admin_read on public.cs_auto for select to authenticated using ((select private.is_admin()));
drop policy if exists cs_auto_admin_write on public.cs_auto;
create policy cs_auto_admin_write on public.cs_auto for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- a szervező a névsort is láthatja (cserejátékos felvételéhez)
drop policy if exists rosters_admin_read on public.scrim_rosters;
create policy rosters_admin_read on public.scrim_rosters for select to authenticated using ((select private.is_admin()));

-- ---------- élő frissítés a böngészőben ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cs_live') then
    execute 'alter publication supabase_realtime add table public.cs_live';
  end if;
end $$;
