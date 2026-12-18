-- =====================================================================
--  MECHWART – Egyeztető chat a meccsekhez + push-értesítések
--  Futtatás: Supabase → SQL Editor → New query → az egész fájl → Run
--  Többször is lefuttatható.
--
--  Ki látja egy meccs chatjét: a két csapat kapitánya és az adminok.
--  Kapitány: a public.captains táblában megadott Discord-név. Ha egy
--  csapathoz még nincs kapitány megadva, átmenetileg a csapat összes
--  nevezett tagja (team_members) kapitánynak számít.
-- =====================================================================

-- ---------- 1. Táblák ----------
create table if not exists public.captains (
  game    text not null check (game in ('cs2','lol')),
  team    text not null,
  discord text not null,                       -- Discord-felhasználónév, kisbetűvel
  primary key (game, team, discord)
);

create table if not exists public.match_messages (
  id            uuid primary key default gen_random_uuid(),
  match_id      text not null references public.matches(id) on delete cascade,
  author        uuid references public.profiles(id) on delete set null,
  side          smallint check (side in (1,2)),             -- melyik csapat nevében (null = admin / rendszer)
  kind          text not null default 'text' check (kind in ('text','proposal','system')),
  body          text check (char_length(body) <= 1000),
  slots         timestamptz[],                               -- javaslatnál 1–3 időpont
  status        text check (status in ('nyitott','elfogadva','jovahagyva','elutasitva','visszavonva')),
  accepted_slot timestamptz,
  accepted_by   uuid references public.profiles(id) on delete set null,
  approved_by   uuid references public.profiles(id) on delete set null,
  deleted       boolean not null default false,
  created_at    timestamptz not null default now()
);
create index if not exists match_messages_match_idx on public.match_messages (match_id, created_at);

create table if not exists public.match_reads (
  user_id   uuid not null references public.profiles(id) on delete cascade,
  match_id  text not null references public.matches(id) on delete cascade,
  last_read timestamptz not null default now(),
  primary key (user_id, match_id)
);

create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  ua         text,
  created_at timestamptz not null default now()
);

-- titkos beállítások (értesítő függvény címe és kulcsa) – csak a szerver látja
create table if not exists private.app_config (
  key   text primary key,
  value text not null
);

alter table public.captains           enable row level security;
alter table public.match_messages     enable row level security;
alter table public.match_reads        enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.captains, public.match_messages, public.match_reads, public.push_subscriptions from anon, authenticated;
revoke all on private.app_config from public, anon, authenticated;

-- ---------- 2. Ki melyik csapat kapitánya ----------
create or replace function private.egy_my_teams(p_game text)
returns setof text language sql stable security definer set search_path = '' as $$
  select c.team
  from public.captains c
  join public.profiles p on p.id = (select auth.uid())
  where c.game = p_game and (c.discord = lower(p.username) or c.discord = lower(p.display_name))
  union
  select t.team
  from public.team_members t
  join public.profiles p on p.id = (select auth.uid())
  where t.game = p_game
    and (t.discord = lower(p.username) or t.discord = lower(p.display_name))
    and not exists (select 1 from public.captains c where c.game = t.game and c.team = t.team);
$$;

-- melyik oldalon áll a hívó az adott meccsen (1 / 2 / null)
create or replace function private.egy_side(p_match text)
returns smallint language sql stable security definer set search_path = '' as $$
  select case
    when m.team1 in (select private.egy_my_teams(m.game)) then 1::smallint
    when m.team2 in (select private.egy_my_teams(m.game)) then 2::smallint
  end
  from public.matches m where m.id = p_match;
$$;

create or replace function private.egy_can(p_match text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or private.egy_side(p_match) is not null;
$$;

-- olvasás: csak a két kapitány és az adminok (a Realtime is ezt használja)
drop policy if exists egy_read on public.match_messages;
create policy egy_read on public.match_messages for select to authenticated using (private.egy_can(match_id));
grant select on public.match_messages to authenticated;

-- a nevezési listát (Discord-nevek) csak a szervezők láthatják, a kapitányok kezeléséhez
drop policy if exists tm_admin_read on public.team_members;
create policy tm_admin_read on public.team_members for select to authenticated using (private.is_admin());
grant select on public.team_members to authenticated;

drop policy if exists cap_admin on public.captains;
create policy cap_admin on public.captains for all to authenticated using (private.is_admin()) with check (private.is_admin());
grant select, insert, delete on public.captains to authenticated;

-- ---------- 3. Időpont-ellenőrzés ----------
-- hiba szövege, ha a sáv nem jó; null, ha rendben van
create or replace function private.egy_slot_error(p_match text, p_slot timestamptz)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  m public.matches; gap interval; loc timestamp; clash text;
begin
  select * into m from public.matches where id = p_match;
  gap := case when m.game = 'cs2' then interval '75 minutes' else interval '60 minutes' end;
  loc := p_slot at time zone 'Europe/Budapest';
  if p_slot < now() + interval '3 hours' then
    return 'Legalább 3 órával előre kell javasolni.';
  end if;
  if extract(minute from loc)::int % 15 <> 0 then
    return 'Csak negyedórás kezdés lehet (pl. 18:00, 18:15).';
  end if;
  if loc::time < time '15:00' or loc::time > time '21:45' then
    return 'Kezdés 15:00 és 21:45 között lehet.';
  end if;
  select o.team1 || ' – ' || o.team2 || ' (' || to_char(o.kickoff at time zone 'Europe/Budapest', 'MM.DD. HH24:MI') || ')'
    into clash
  from public.matches o
  where o.game = m.game and o.id <> m.id and o.winner is null
    and o.kickoff > p_slot - gap and o.kickoff < p_slot + gap
  limit 1;
  if clash is not null then
    return 'Ütközik egy másik meccsel: ' || clash || '.';
  end if;
  return null;
end $$;

-- a kliens előre megmutatja, melyik sáv foglalt
create or replace function private.egy_check_slot(p_match text, p_slot timestamptz)
returns text language sql stable security definer set search_path = '' as $$
  select case when private.egy_can(p_match) then private.egy_slot_error(p_match, p_slot) else 'Nincs jogosultságod.' end;
$$;

-- ---------- 4. Üzenetek és javaslatok ----------
create or replace function private.egy_send(p_match text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_side smallint;
begin
  if not private.egy_can(p_match) then raise exception 'Nincs jogosultságod ehhez a meccshez.'; end if;
  if coalesce(btrim(p_body), '') = '' then raise exception 'Üres üzenet.'; end if;
  v_side := private.egy_side(p_match);
  insert into public.match_messages (match_id, author, side, kind, body)
  values (p_match, auth.uid(), v_side, 'text', left(btrim(p_body), 1000))
  returning id into v_id;
  insert into public.match_reads (user_id, match_id, last_read) values (auth.uid(), p_match, now())
  on conflict (user_id, match_id) do update set last_read = now();
  return v_id;
end $$;

create or replace function private.egy_propose(p_match text, p_slots timestamptz[], p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_side smallint; s timestamptz; err text; m public.matches;
begin
  if not private.egy_can(p_match) then raise exception 'Nincs jogosultságod ehhez a meccshez.'; end if;
  select * into m from public.matches where id = p_match;
  if m.winner is not null then raise exception 'Ez a meccs már lement.'; end if;
  if coalesce(array_length(p_slots, 1), 0) not between 1 and 3 then raise exception '1–3 időpontot adj meg.'; end if;
  foreach s in array p_slots loop
    err := private.egy_slot_error(p_match, s);
    if err is not null then
      raise exception '%: %', to_char(s at time zone 'Europe/Budapest', 'MM.DD. HH24:MI'), err;
    end if;
  end loop;
  v_side := private.egy_side(p_match);
  -- a korábbi, még nyitott javaslatok visszavonva
  update public.match_messages set status = 'visszavonva'
   where match_id = p_match and kind = 'proposal' and status in ('nyitott','elfogadva');
  insert into public.match_messages (match_id, author, side, kind, body, slots, status)
  values (p_match, auth.uid(), v_side, 'proposal', nullif(left(btrim(coalesce(p_note,'')), 500), ''),
          (select array_agg(distinct x order by x) from unnest(p_slots) x), 'nyitott')
  returning id into v_id;
  insert into public.match_reads (user_id, match_id, last_read) values (auth.uid(), p_match, now())
  on conflict (user_id, match_id) do update set last_read = now();
  return v_id;
end $$;

create or replace function private.egy_answer(p_msg uuid, p_slot timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.match_messages; v_side smallint; err text;
begin
  select * into r from public.match_messages where id = p_msg and kind = 'proposal';
  if r.id is null then raise exception 'Nincs ilyen javaslat.'; end if;
  if not private.egy_can(r.match_id) then raise exception 'Nincs jogosultságod.'; end if;
  v_side := private.egy_side(r.match_id);
  if r.status <> 'nyitott' then raise exception 'Ez a javaslat már nem nyitott.'; end if;
  if v_side is null or v_side = r.side then raise exception 'A javaslatot a másik csapat kapitánya fogadhatja el.'; end if;
  if p_slot is null then
    update public.match_messages set status = 'elutasitva', accepted_by = auth.uid() where id = p_msg;
    insert into public.match_messages (match_id, author, side, kind, body)
    values (r.match_id, auth.uid(), v_side, 'system', 'elutasította a javaslatot.');
    return;
  end if;
  if not (p_slot = any (r.slots)) then raise exception 'Ez az időpont nem szerepel a javaslatban.'; end if;
  err := private.egy_slot_error(r.match_id, p_slot);
  if err is not null then raise exception '%', err; end if;
  update public.match_messages set status = 'elfogadva', accepted_slot = p_slot, accepted_by = auth.uid() where id = p_msg;
  insert into public.match_messages (match_id, author, side, kind, body)
  values (r.match_id, auth.uid(), v_side, 'system',
          'elfogadta: ' || to_char(p_slot at time zone 'Europe/Budapest', 'MM.DD. HH24:MI') || '. Szervezői jóváhagyásra vár.');
end $$;

create or replace function private.egy_withdraw(p_msg uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.match_messages;
begin
  select * into r from public.match_messages where id = p_msg and kind = 'proposal';
  if r.id is null then raise exception 'Nincs ilyen javaslat.'; end if;
  if not (private.is_admin() or private.egy_side(r.match_id) = r.side) then raise exception 'Csak a javasló csapat vonhatja vissza.'; end if;
  if r.status not in ('nyitott','elfogadva') then raise exception 'Ez a javaslat már lezárult.'; end if;
  update public.match_messages set status = 'visszavonva' where id = p_msg;
end $$;

-- admin: jóváhagyás. Elfogadott javaslatnál a választott időpont, nyitottnál az admin választ (p_slot)
create or replace function private.egy_approve(p_msg uuid, p_slot timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.match_messages; m public.matches; v_slot timestamptz; err text; d date;
begin
  if not private.is_admin() then raise exception 'Csak szervező hagyhatja jóvá.'; end if;
  select * into r from public.match_messages where id = p_msg and kind = 'proposal';
  if r.id is null then raise exception 'Nincs ilyen javaslat.'; end if;
  if r.status not in ('nyitott','elfogadva') then raise exception 'Ez a javaslat már lezárult.'; end if;
  v_slot := coalesce(p_slot, r.accepted_slot);
  if v_slot is null or not (v_slot = any (r.slots)) then raise exception 'Válassz egy időpontot a javaslatból.'; end if;
  select * into m from public.matches where id = r.match_id;
  select string_agg(o.team1 || ' – ' || o.team2, ', ') into err
    from public.matches o
   where o.game = m.game and o.id <> m.id and o.winner is null
     and o.kickoff > v_slot - (case when m.game = 'cs2' then interval '75 minutes' else interval '60 minutes' end)
     and o.kickoff < v_slot + (case when m.game = 'cs2' then interval '75 minutes' else interval '60 minutes' end);
  if err is not null then raise exception 'Ütközik: %', err; end if;

  update public.matches set kickoff = v_slot where id = m.id;
  update public.match_messages set status = 'jovahagyva', accepted_slot = v_slot, approved_by = auth.uid() where id = p_msg;
  insert into public.match_messages (match_id, author, side, kind, body)
  values (m.id, auth.uid(), null, 'system',
          'A szervezők jóváhagyták. Az új időpont: ' || to_char(v_slot at time zone 'Europe/Budapest', 'YYYY.MM.DD. HH24:MI') || '.');

  -- CS2-nél azon a napon a scrimfoglalás lezárul, a már meglévő foglalások lemondva
  if m.game = 'cs2' then
    d := (v_slot at time zone 'Europe/Budapest')::date;
    insert into public.scrim_blocks (day, reason) values (d, 'Bajnoki meccs: ' || m.team1 || ' – ' || m.team2)
    on conflict do nothing;
    update public.scrim_bookings set status = 'lemondva', note = coalesce(note || ' · ', '') || 'bajnoki meccs miatt'
     where status in ('nyitott','megerositett') and (starts_at at time zone 'Europe/Budapest')::date = d;
  end if;
end $$;

create or replace function private.egy_delete(p_msg uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Csak szervező törölhet.'; end if;
  update public.match_messages set deleted = true, body = null, slots = case when kind = 'proposal' then slots end where id = p_msg;
end $$;

create or replace function private.egy_mark_read(p_match text)
returns void language sql security definer set search_path = '' as $$
  insert into public.match_reads (user_id, match_id, last_read)
  select auth.uid(), p_match, now() where private.egy_can(p_match)
  on conflict (user_id, match_id) do update set last_read = now();
$$;

-- ---------- 5. Listák ----------
-- a hívó meccsei (adminnál az összes le nem játszott), olvasatlan számmal
create or replace function private.egy_my_matches()
returns table (id text, game text, round text, team1 text, team2 text, kickoff timestamptz, side smallint,
               unread int, last_at timestamptz, last_body text, pending text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.game, m.round, m.team1, m.team2, m.kickoff, private.egy_side(m.id),
         (select count(*)::int from public.match_messages x
           where x.match_id = m.id and x.author is distinct from auth.uid() and not x.deleted
             and x.created_at > coalesce((select r.last_read from public.match_reads r where r.user_id = auth.uid() and r.match_id = m.id), '-infinity')),
         (select max(x.created_at) from public.match_messages x where x.match_id = m.id),
         (select case when x.kind = 'proposal' then 'Időpont-javaslat' else x.body end
            from public.match_messages x where x.match_id = m.id and not x.deleted order by x.created_at desc limit 1),
         (select x.status from public.match_messages x where x.match_id = m.id and x.kind = 'proposal'
             and x.status in ('nyitott','elfogadva') order by x.created_at desc limit 1)
  from public.matches m
  where m.winner is null and m.kickoff > now() - interval '1 day'
    and (private.is_admin() or private.egy_side(m.id) is not null)
  order by m.kickoff;
$$;

create or replace function private.egy_messages(p_match text)
returns table (id uuid, side smallint, kind text, body text, slots timestamptz[], status text, accepted_slot timestamptz,
               deleted boolean, created_at timestamptz, author_name text, author_avatar text, is_me boolean, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select x.id, x.side, x.kind, x.body, x.slots, x.status, x.accepted_slot, x.deleted, x.created_at,
         coalesce(p.display_name, p.username, 'ismeretlen'), p.avatar_url, x.author = auth.uid(),
         exists (select 1 from public.admins a where a.user_id = x.author)
  from public.match_messages x
  left join public.profiles p on p.id = x.author
  where x.match_id = p_match and private.egy_can(p_match)
  order by x.created_at;
$$;

-- ---------- 6. Push-feliratkozás ----------
create or replace function private.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text)
returns void language sql security definer set search_path = '' as $$
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, ua)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua;
$$;
create or replace function private.push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- ---------- 7. Nyilvános burkolók ----------
create or replace function public.egy_my_matches() returns table (id text, game text, round text, team1 text, team2 text, kickoff timestamptz, side smallint, unread int, last_at timestamptz, last_body text, pending text)
  language sql stable security invoker set search_path = '' as $$ select * from private.egy_my_matches() $$;
create or replace function public.egy_messages(p_match text) returns table (id uuid, side smallint, kind text, body text, slots timestamptz[], status text, accepted_slot timestamptz, deleted boolean, created_at timestamptz, author_name text, author_avatar text, is_me boolean, is_admin boolean)
  language sql stable security invoker set search_path = '' as $$ select * from private.egy_messages(p_match) $$;
create or replace function public.egy_send(p_match text, p_body text) returns uuid
  language sql security invoker set search_path = '' as $$ select private.egy_send(p_match, p_body) $$;
create or replace function public.egy_propose(p_match text, p_slots timestamptz[], p_note text default null) returns uuid
  language sql security invoker set search_path = '' as $$ select private.egy_propose(p_match, p_slots, p_note) $$;
create or replace function public.egy_answer(p_msg uuid, p_slot timestamptz default null) returns void
  language sql security invoker set search_path = '' as $$ select private.egy_answer(p_msg, p_slot) $$;
create or replace function public.egy_withdraw(p_msg uuid) returns void
  language sql security invoker set search_path = '' as $$ select private.egy_withdraw(p_msg) $$;
create or replace function public.egy_approve(p_msg uuid, p_slot timestamptz default null) returns void
  language sql security invoker set search_path = '' as $$ select private.egy_approve(p_msg, p_slot) $$;
create or replace function public.egy_delete(p_msg uuid) returns void
  language sql security invoker set search_path = '' as $$ select private.egy_delete(p_msg) $$;
create or replace function public.egy_mark_read(p_match text) returns void
  language sql security invoker set search_path = '' as $$ select private.egy_mark_read(p_match) $$;
create or replace function public.egy_check_slot(p_match text, p_slot timestamptz) returns text
  language sql stable security invoker set search_path = '' as $$ select private.egy_check_slot(p_match, p_slot) $$;
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null) returns void
  language sql security invoker set search_path = '' as $$ select private.push_subscribe(p_endpoint, p_p256dh, p_auth, p_ua) $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void
  language sql security invoker set search_path = '' as $$ select private.push_unsubscribe(p_endpoint) $$;

do $$
declare f text;
begin
  foreach f in array array[
    'private.egy_my_teams(text)', 'private.egy_side(text)', 'private.egy_can(text)', 'private.egy_slot_error(text, timestamptz)',
    'private.egy_check_slot(text, timestamptz)', 'private.egy_send(text, text)', 'private.egy_propose(text, timestamptz[], text)',
    'private.egy_answer(uuid, timestamptz)', 'private.egy_withdraw(uuid)', 'private.egy_approve(uuid, timestamptz)',
    'private.egy_delete(uuid)', 'private.egy_mark_read(text)', 'private.egy_my_matches()', 'private.egy_messages(text)',
    'private.push_subscribe(text, text, text, text)', 'private.push_unsubscribe(text)',
    'public.egy_my_matches()', 'public.egy_messages(text)', 'public.egy_send(text, text)', 'public.egy_propose(text, timestamptz[], text)',
    'public.egy_answer(uuid, timestamptz)', 'public.egy_withdraw(uuid)', 'public.egy_approve(uuid, timestamptz)',
    'public.egy_delete(uuid)', 'public.egy_mark_read(text)', 'public.egy_check_slot(text, timestamptz)',
    'public.push_subscribe(text, text, text, text)', 'public.push_unsubscribe(text)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------- 8. Élő frissítés (Realtime) ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_messages') then
    alter publication supabase_realtime add table public.match_messages;
  end if;
end $$;

-- ---------- 9. Értesítés minden új üzenetnél (pg_net → ertesito függvény) ----------
-- Beállítás egyszer (a saját értékeiddel):
--   insert into private.app_config values
--     ('ertesito_url', 'https://<projekt>.supabase.co/functions/v1/ertesito'),
--     ('ertesito_secret', '<ugyanaz, mint a ERTESITO_SECRET titok>')
--   on conflict (key) do update set value = excluded.value;
create or replace function private.egy_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select value into v_url from private.app_config where key = 'ertesito_url';
  select value into v_secret from private.app_config where key = 'ertesito_secret';
  if v_url is null or v_secret is null then return new; end if;
  begin
    perform net.http_post(
      url := v_url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      body := jsonb_build_object('message_id', new.id));
  exception when others then
    null;  -- az értesítés hibája soha ne akassza meg az üzenetküldést
  end;
  return new;
end $$;
revoke all on function private.egy_notify() from public, anon, authenticated;

drop trigger if exists egy_notify_trg on public.match_messages;
create trigger egy_notify_trg after insert on public.match_messages
  for each row execute function private.egy_notify();
