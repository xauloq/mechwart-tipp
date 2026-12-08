-- =====================================================================
--  MECHWART – 7. frissítés: belépők (játékos · szervező · néző) és beléptetés
--  Supabase → SQL Editor → New query → az egész fájl bemásolva → Run
--  Többször is lefuttatható, a meglévő adatokhoz nem nyúl.
--
--  • events:  rendezvények (most egy „teszt” sor), nézői igénylés be/ki, létszámkorlát
--  • tickets: egy sor = egy belépő; a QR-kódban a véletlen „code” van, ebből nem lehet kitalálni másét
--  • a nézők Discord-belépéssel maguk igényelnek (egy fő = egy belépő rendezvényenként)
--  • a játékos- és szervezői belépőket a szervezők hozzák létre a /admin/belepok/ oldalon
--  • a beléptetést csak szervező végezheti; egy belépővel csak egyszer lehet bemenni
-- =====================================================================

create schema if not exists private;

-- ---------- rendezvények ----------
create table if not exists public.events (
  id              text primary key,
  title           text not null,
  venue           text,
  starts_at       timestamptz,
  spectators_open boolean not null default false,
  spectator_limit int,
  created_at      timestamptz not null default now()
);
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant select on public.events to anon, authenticated;
grant insert, update on public.events to authenticated;
drop policy if exists "events: mindenki olvashatja" on public.events;
create policy "events: mindenki olvashatja" on public.events for select to anon, authenticated using (true);
drop policy if exists "events: szervezo modosithatja" on public.events;
create policy "events: szervezo modosithatja" on public.events for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "events: szervezo letrehozhatja" on public.events;
create policy "events: szervezo letrehozhatja" on public.events for insert to authenticated
  with check ((select private.is_admin()));

insert into public.events (id, title, venue, starts_at, spectators_open, spectator_limit)
values ('teszt', 'Teszt belépő', 'DEAC E-sport · Debrecen', null, true, null)
on conflict (id) do nothing;

-- ---------- belépők ----------
create table if not exists public.tickets (
  id            uuid primary key default gen_random_uuid(),
  no            bigint generated always as identity,
  code          text not null unique default replace(gen_random_uuid()::text, '-', ''),
  event_id      text not null references public.events on delete cascade default 'teszt',
  kind          text not null check (kind in ('jatekos', 'szervezo', 'nezo')),
  name          text not null check (length(name) between 1 and 80),
  team          text check (team is null or length(team) <= 80),
  user_id       uuid references auth.users on delete set null,
  revoked       boolean not null default false,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid(),
  checked_in_at timestamptz,
  checked_in_by uuid
);
create unique index if not exists tickets_one_spectator_per_user on public.tickets (event_id, user_id) where kind = 'nezo' and user_id is not null;
create index if not exists tickets_event on public.tickets (event_id);

alter table public.tickets enable row level security;
revoke all on public.tickets from anon, authenticated;
grant select, insert, update, delete on public.tickets to authenticated;

drop policy if exists "tickets: sajat vagy szervezo olvashatja" on public.tickets;
create policy "tickets: sajat vagy szervezo olvashatja" on public.tickets for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "tickets: szervezo letrehozhatja" on public.tickets;
create policy "tickets: szervezo letrehozhatja" on public.tickets for insert to authenticated
  with check ((select private.is_admin()));
drop policy if exists "tickets: szervezo modosithatja" on public.tickets;
create policy "tickets: szervezo modosithatja" on public.tickets for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "tickets: szervezo torolheti" on public.tickets;
create policy "tickets: szervezo torolheti" on public.tickets for delete to authenticated
  using ((select private.is_admin()));

-- ---------- egy belépő megjelenítése a kód alapján (a belépő linkje ezt hívja, belépés nélkül is) ----------
-- Csak a belépőn amúgy is látható adatokat adja vissza.
create or replace function private.ticket_by_code(p_code text)
returns table (no bigint, code text, kind text, name text, team text, revoked boolean, checked_in_at timestamptz,
               event_id text, event_title text, venue text, starts_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.no, t.code, t.kind, t.name, t.team, t.revoked, t.checked_in_at, e.id, e.title, e.venue, e.starts_at
  from public.tickets t join public.events e on e.id = t.event_id
  where t.code = p_code and length(p_code) = 32;
$$;
create or replace function public.ticket_by_code(p_code text)
returns table (no bigint, code text, kind text, name text, team text, revoked boolean, checked_in_at timestamptz,
               event_id text, event_title text, venue text, starts_at timestamptz)
language sql stable set search_path = '' as $$ select * from private.ticket_by_code(p_code); $$;
revoke all on function private.ticket_by_code(text) from public;
grant execute on function private.ticket_by_code(text) to anon, authenticated;
grant execute on function public.ticket_by_code(text) to anon, authenticated;

-- ---------- nézői belépő igénylése (Discord-belépéssel) ----------
create or replace function private.claim_ticket(p_event text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.events;
  v_code text;
  v_name text;
  v_count int;
begin
  if v_uid is null then raise exception 'Előbb lépj be a Discord-fiókoddal.'; end if;
  select * into v_ev from public.events where id = p_event;
  if not found then raise exception 'Nincs ilyen rendezvény.'; end if;

  select code into v_code from public.tickets where event_id = p_event and user_id = v_uid and kind = 'nezo' and not revoked;
  if found then return v_code; end if;

  if not v_ev.spectators_open then raise exception 'A nézői belépők igénylése most nincs nyitva.'; end if;
  if v_ev.spectator_limit is not null then
    perform pg_advisory_xact_lock(hashtext('tickets:' || p_event));
    select count(*) into v_count from public.tickets where event_id = p_event and kind = 'nezo' and not revoked;
    if v_count >= v_ev.spectator_limit then raise exception 'Elfogytak a nézői belépők.'; end if;
  end if;

  select coalesce(nullif(p.display_name, ''), p.username, 'Néző') into v_name from public.profiles p where p.id = v_uid;
  insert into public.tickets (event_id, kind, name, user_id, created_by)
  values (p_event, 'nezo', left(coalesce(v_name, 'Néző'), 80), v_uid, v_uid)
  returning code into v_code;
  return v_code;
end;
$$;
create or replace function public.claim_ticket(p_event text)
returns text language sql volatile set search_path = '' as $$ select private.claim_ticket(p_event); $$;
revoke all on function private.claim_ticket(text) from public;
grant execute on function private.claim_ticket(text) to authenticated;
revoke all on function public.claim_ticket(text) from public, anon;
grant execute on function public.claim_ticket(text) to authenticated;

-- ---------- beléptetés (csak szervező) ----------
-- Visszaad: allapot = 'ok' | 'mar_bent' | 'visszavonva' | 'ismeretlen', és a belépő adatai
create or replace function private.check_in(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  t public.tickets;
begin
  if not (select private.is_admin()) then raise exception 'Beléptetni csak szervező tud.'; end if;
  select * into t from public.tickets where code = p_code for update;
  if not found then return jsonb_build_object('allapot', 'ismeretlen'); end if;
  if t.revoked then
    return jsonb_build_object('allapot', 'visszavonva', 'no', t.no, 'name', t.name, 'kind', t.kind, 'team', t.team);
  end if;
  if t.checked_in_at is not null then
    return jsonb_build_object('allapot', 'mar_bent', 'no', t.no, 'name', t.name, 'kind', t.kind, 'team', t.team, 'checked_in_at', t.checked_in_at);
  end if;
  update public.tickets set checked_in_at = now(), checked_in_by = (select auth.uid()) where id = t.id;
  return jsonb_build_object('allapot', 'ok', 'no', t.no, 'name', t.name, 'kind', t.kind, 'team', t.team, 'checked_in_at', now());
end;
$$;
create or replace function public.check_in(p_code text)
returns jsonb language sql volatile set search_path = '' as $$ select private.check_in(p_code); $$;
revoke all on function private.check_in(text) from public;
grant execute on function private.check_in(text) to authenticated;
revoke all on function public.check_in(text) from public, anon;
grant execute on function public.check_in(text) to authenticated;
