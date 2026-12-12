-- =====================================================================
--  MECHWART – 8. frissítés: scrimek (gyakorlómeccsek) foglalása a versenyszerverre
--  Supabase → SQL Editor → New query → az egész fájl bemásolva → Run
--  Többször is lefuttatható; a beállításokat és a foglalásokat nem írja felül.
--
--  • scrim_settings: be/ki, foglalható napok és órák, sávhossz, heti keret, nézők
--  • scrim_blocks:   lezárt napok (meccsnapok, ünnepek)
--  • scrim_rosters:  a csapatok Steam ID-i (ebből készül a meccsfájl; a verseny névsora)
--  • scrim_captains: ha egy csapatnál van itt bejegyzés, csak ők foglalhatnak; ha nincs, a csapat bármelyik nevezett tagja
--  • scrim_bookings: a foglalások (nyitott → megerősített → fut → lezárt / lemondva)
--  • scrim_secrets:  az egyszeri szerverjelszó és a meccsfájl kulcsa (a böngészőből nem olvasható)
-- =====================================================================

create schema if not exists private;

-- ---------- beállítások (egy sor) ----------
create table if not exists public.scrim_settings (
  id             int primary key default 1 check (id = 1),
  enabled        boolean not null default false,
  days           int[] not null default '{1,2,3,4}',          -- ISO hét napjai: 1 = hétfő … 7 = vasárnap
  start_min      int not null default 1020 check (start_min between 0 and 1440),   -- 17:00
  end_min        int not null default 1320 check (end_min between 0 and 1440),     -- 22:00
  slot_min       int not null default 120 check (slot_min between 30 and 300),
  max_per_week   int not null default 2 check (max_per_week between 0 and 20),
  days_ahead     int not null default 14 check (days_ahead between 1 and 60),
  spectators     jsonb not null default '{"76561199207168627":"d3lta4k","76561198304855933":"tatreaso"}'::jsonb,
  min_ready      int not null default 5 check (min_ready between 1 and 5),
  updated_at     timestamptz not null default now()
);
insert into public.scrim_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.scrim_blocks (
  day    date primary key,
  reason text
);

create table if not exists public.scrim_rosters (
  team    text not null,
  steamid text not null check (steamid ~ '^[0-9]{17}$'),
  name    text not null,
  primary key (team, steamid)
);

create table if not exists public.scrim_captains (
  team    text not null,
  discord text not null,                       -- Discord felhasználónév, kisbetűvel
  primary key (team, discord)
);

create table if not exists public.scrim_bookings (
  id          uuid primary key default gen_random_uuid(),
  no          bigint generated always as identity,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  team1       text not null,
  team2       text,
  invited     boolean not null default false,  -- true: team2-t kihívták, nekik kell elfogadni
  map         text check (map is null or map in ('de_ancient','de_anubis','de_cache','de_dust2','de_inferno','de_mirage','de_nuke')),
  status      text not null default 'nyitott' check (status in ('nyitott','megerositett','fut','lezart','lemondva')),
  note        text check (note is null or length(note) <= 200),
  created_by  uuid default auth.uid(),
  accepted_by uuid,
  created_at  timestamptz not null default now(),
  loaded_at   timestamptz,
  ended_at    timestamptz,
  last_error  text,
  check (ends_at > starts_at),
  check (team2 is null or team2 <> team1)
);
create index if not exists scrim_bookings_time on public.scrim_bookings (starts_at);

create table if not exists public.scrim_secrets (
  booking_id uuid primary key references public.scrim_bookings on delete cascade,
  password   text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  load_token text not null default replace(gen_random_uuid()::text, '-', '')
);

-- ---------- jogosultságok ----------
alter table public.scrim_settings enable row level security;
alter table public.scrim_blocks   enable row level security;
alter table public.scrim_rosters  enable row level security;
alter table public.scrim_captains enable row level security;
alter table public.scrim_bookings enable row level security;
alter table public.scrim_secrets  enable row level security;
revoke all on public.scrim_settings, public.scrim_blocks, public.scrim_rosters, public.scrim_captains, public.scrim_bookings, public.scrim_secrets from anon, authenticated;

grant select on public.scrim_settings, public.scrim_blocks, public.scrim_bookings to anon, authenticated;
grant update on public.scrim_settings to authenticated;
grant insert, delete on public.scrim_blocks to authenticated;
grant select, insert, delete on public.scrim_captains to authenticated;
grant select on public.scrim_rosters to authenticated;
grant insert, delete on public.scrim_rosters to authenticated;

drop policy if exists "scrim_settings: olvasas" on public.scrim_settings;
create policy "scrim_settings: olvasas" on public.scrim_settings for select to anon, authenticated using (true);
drop policy if exists "scrim_settings: szervezo" on public.scrim_settings;
create policy "scrim_settings: szervezo" on public.scrim_settings for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "scrim_blocks: olvasas" on public.scrim_blocks;
create policy "scrim_blocks: olvasas" on public.scrim_blocks for select to anon, authenticated using (true);
drop policy if exists "scrim_blocks: szervezo uj" on public.scrim_blocks;
create policy "scrim_blocks: szervezo uj" on public.scrim_blocks for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "scrim_blocks: szervezo torol" on public.scrim_blocks;
create policy "scrim_blocks: szervezo torol" on public.scrim_blocks for delete to authenticated using ((select private.is_admin()));

drop policy if exists "scrim_rosters: szervezo" on public.scrim_rosters;
create policy "scrim_rosters: szervezo" on public.scrim_rosters for select to authenticated using ((select private.is_admin()));
drop policy if exists "scrim_rosters: szervezo uj" on public.scrim_rosters;
create policy "scrim_rosters: szervezo uj" on public.scrim_rosters for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "scrim_rosters: szervezo torol" on public.scrim_rosters;
create policy "scrim_rosters: szervezo torol" on public.scrim_rosters for delete to authenticated using ((select private.is_admin()));

drop policy if exists "scrim_captains: szervezo" on public.scrim_captains;
create policy "scrim_captains: szervezo" on public.scrim_captains for select to authenticated using ((select private.is_admin()));
drop policy if exists "scrim_captains: szervezo uj" on public.scrim_captains;
create policy "scrim_captains: szervezo uj" on public.scrim_captains for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "scrim_captains: szervezo torol" on public.scrim_captains;
create policy "scrim_captains: szervezo torol" on public.scrim_captains for delete to authenticated using ((select private.is_admin()));

drop policy if exists "scrim_bookings: olvasas" on public.scrim_bookings;
create policy "scrim_bookings: olvasas" on public.scrim_bookings for select to anon, authenticated using (true);
-- a foglalások írása csak az alábbi függvényeken át történik

-- ---------- segédfüggvények ----------
-- mely csapatok nevében foglalhat a bejelentkezett felhasználó
create or replace function private.scrim_my_teams()
returns setof text language sql stable security definer set search_path = '' as $$
  select distinct t.team
  from public.team_members t
  join public.profiles p on p.id = (select auth.uid())
  where t.game = 'cs2'
    and (t.discord = lower(p.username) or t.discord = lower(p.display_name))
    and not exists (select 1 from public.scrim_captains c where c.team = t.team)
  union
  select c.team
  from public.scrim_captains c
  join public.profiles p on p.id = (select auth.uid())
  where c.discord = lower(p.username) or c.discord = lower(p.display_name);
$$;
create or replace function public.scrim_my_teams()
returns setof text language sql stable set search_path = '' as $$ select * from private.scrim_my_teams(); $$;

-- a választható csapatok (akiknek van névsoruk)
create or replace function private.scrim_teams()
returns setof text language sql stable security definer set search_path = '' as $$
  select distinct team from public.scrim_rosters order by 1;
$$;
create or replace function public.scrim_teams()
returns setof text language sql stable set search_path = '' as $$ select * from private.scrim_teams(); $$;

-- ---------- foglalás ----------
create or replace function private.scrim_book(p_team text, p_start timestamptz, p_opponent text, p_map text, p_note text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.scrim_settings;
  v_local timestamp := p_start at time zone 'Europe/Budapest';
  v_min int := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  v_end timestamptz;
  v_id uuid;
  v_week date := date_trunc('week', v_local)::date;
begin
  if (select auth.uid()) is null then raise exception 'Előbb lépj be a Discord-fiókoddal.'; end if;
  if not exists (select 1 from private.scrim_my_teams() t where t = p_team) then
    raise exception 'Ennek a csapatnak a nevében nem foglalhatsz.'; end if;
  select * into s from public.scrim_settings where id = 1;
  if not s.enabled then raise exception 'A scrimfoglalás most ki van kapcsolva.'; end if;
  if p_opponent is not null and p_opponent = p_team then raise exception 'Magatok ellen nem foglalhattok.'; end if;
  if p_opponent is not null and not exists (select 1 from public.scrim_rosters where team = p_opponent) then
    raise exception 'Ismeretlen ellenfél.'; end if;
  if not exists (select 1 from public.scrim_rosters where team = p_team) then
    raise exception 'A csapatotok névsora hiányzik, szólj egy szervezőnek.'; end if;

  if p_start < now() + interval '30 minutes' then raise exception 'Legalább fél órával a kezdés előtt kell foglalni.'; end if;
  if p_start > now() + make_interval(days => s.days_ahead) then raise exception 'Ilyen messzire még nem lehet foglalni.'; end if;
  if not (extract(isodow from v_local)::int = any (s.days)) then raise exception 'Ezen a napon nem lehet scrimet foglalni.'; end if;
  if exists (select 1 from public.scrim_blocks b where b.day = v_local::date) then raise exception 'Ez a nap le van zárva (meccsnap vagy szünet).'; end if;
  if v_min < s.start_min or v_min + s.slot_min > s.end_min or (v_min - s.start_min) % s.slot_min <> 0 then
    raise exception 'Ez nem érvényes kezdési időpont.'; end if;
  v_end := p_start + make_interval(mins => s.slot_min);

  perform pg_advisory_xact_lock(hashtext('scrim-booking'));
  if exists (select 1 from public.scrim_bookings b
             where b.status in ('nyitott','megerositett','fut')
               and tstzrange(b.starts_at, b.ends_at) && tstzrange(p_start, v_end)) then
    raise exception 'Ez az időpont már foglalt.'; end if;
  if (select count(*) from public.scrim_bookings b
      where b.status <> 'lemondva' and p_team in (b.team1, b.team2)
        and date_trunc('week', b.starts_at at time zone 'Europe/Budapest')::date = v_week) >= s.max_per_week then
    raise exception 'Ezen a héten elértétek a heti scrimkeretet (% db).', s.max_per_week; end if;
  if p_opponent is not null and (select count(*) from public.scrim_bookings b
      where b.status <> 'lemondva' and p_opponent in (b.team1, b.team2)
        and date_trunc('week', b.starts_at at time zone 'Europe/Budapest')::date = v_week) >= s.max_per_week then
    raise exception 'Az ellenfél ezen a héten már elérte a heti scrimkeretét.'; end if;

  insert into public.scrim_bookings (starts_at, ends_at, team1, team2, invited, map, note, created_by)
  values (p_start, v_end, p_team, p_opponent, p_opponent is not null, p_map, nullif(left(trim(coalesce(p_note, '')), 200), ''), (select auth.uid()))
  returning id into v_id;
  insert into public.scrim_secrets (booking_id) values (v_id);
  return v_id;
end;
$$;
create or replace function public.scrim_book(p_team text, p_start timestamptz, p_opponent text default null, p_map text default null, p_note text default null)
returns uuid language sql volatile set search_path = '' as $$ select private.scrim_book(p_team, p_start, p_opponent, p_map, p_note); $$;

-- ---------- elfogadás (nyitott scrim vagy kihívás) ----------
create or replace function private.scrim_accept(p_id uuid, p_team text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.scrim_bookings;
  s public.scrim_settings;
  v_week date;
begin
  if not exists (select 1 from private.scrim_my_teams() t where t = p_team) then
    raise exception 'Ennek a csapatnak a nevében nem fogadhatod el.'; end if;
  select * into b from public.scrim_bookings where id = p_id for update;
  if not found or b.status <> 'nyitott' then raise exception 'Ez a scrim már nem fogadható el.'; end if;
  if b.starts_at < now() then raise exception 'Ez a scrim már elkezdődött volna.'; end if;
  if b.team1 = p_team then raise exception 'A saját foglalásotokat nem fogadhatjátok el.'; end if;
  if b.invited and b.team2 <> p_team then raise exception 'Ezt a kihívást egy másik csapat kapta.'; end if;
  if not exists (select 1 from public.scrim_rosters where team = p_team) then
    raise exception 'A csapatotok névsora hiányzik, szólj egy szervezőnek.'; end if;
  select * into s from public.scrim_settings where id = 1;
  v_week := date_trunc('week', b.starts_at at time zone 'Europe/Budapest')::date;
  if not b.invited and (select count(*) from public.scrim_bookings x
      where x.status <> 'lemondva' and p_team in (x.team1, x.team2)
        and date_trunc('week', x.starts_at at time zone 'Europe/Budapest')::date = v_week) >= s.max_per_week then
    raise exception 'Ezen a héten elértétek a heti scrimkeretet.'; end if;
  update public.scrim_bookings set team2 = p_team, status = 'megerositett', accepted_by = (select auth.uid()) where id = p_id;
end;
$$;
create or replace function public.scrim_accept(p_id uuid, p_team text)
returns void language sql volatile set search_path = '' as $$ select private.scrim_accept(p_id, p_team); $$;

-- ---------- lemondás / kihívás elutasítása ----------
create or replace function private.scrim_cancel(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.scrim_bookings;
  v_admin boolean := (select private.is_admin());
begin
  select * into b from public.scrim_bookings where id = p_id for update;
  if not found then raise exception 'Nincs ilyen foglalás.'; end if;
  if not v_admin and not exists (select 1 from private.scrim_my_teams() t where t in (b.team1, b.team2)) then
    raise exception 'Ezt a foglalást nem mondhatod le.'; end if;
  if b.status not in ('nyitott','megerositett') and not v_admin then
    raise exception 'Ez a scrim már elindult vagy lezárult.'; end if;
  update public.scrim_bookings set status = 'lemondva' where id = p_id and status not in ('lezart','lemondva');
end;
$$;
create or replace function public.scrim_cancel(p_id uuid)
returns void language sql volatile set search_path = '' as $$ select private.scrim_cancel(p_id); $$;

-- ---------- csatlakozási adatok (csak a két csapat tagjainak és a szervezőknek) ----------
create or replace function private.scrim_connect(p_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  b public.scrim_bookings;
begin
  select * into b from public.scrim_bookings where id = p_id;
  if not found or b.status not in ('megerositett','fut') then return null; end if;
  if not (select private.is_admin()) and not exists (select 1 from private.scrim_my_teams() t where t in (b.team1, b.team2)) then
    return null; end if;
  return (select password from public.scrim_secrets where booking_id = p_id);
end;
$$;
create or replace function public.scrim_connect(p_id uuid)
returns text language sql stable set search_path = '' as $$ select private.scrim_connect(p_id); $$;

-- ---------- jogok a függvényekre ----------
revoke all on function private.scrim_my_teams(), private.scrim_teams(), private.scrim_book(text, timestamptz, text, text, text),
  private.scrim_accept(uuid, text), private.scrim_cancel(uuid), private.scrim_connect(uuid) from public;
grant execute on function private.scrim_teams() to anon, authenticated;
grant execute on function private.scrim_my_teams(), private.scrim_book(text, timestamptz, text, text, text),
  private.scrim_accept(uuid, text), private.scrim_cancel(uuid), private.scrim_connect(uuid) to authenticated;
revoke all on function public.scrim_my_teams(), public.scrim_book(text, timestamptz, text, text, text),
  public.scrim_accept(uuid, text), public.scrim_cancel(uuid), public.scrim_connect(uuid) from public, anon;
grant execute on function public.scrim_teams() to anon, authenticated;
grant execute on function public.scrim_my_teams(), public.scrim_book(text, timestamptz, text, text, text),
  public.scrim_accept(uuid, text), public.scrim_cancel(uuid), public.scrim_connect(uuid) to authenticated;

-- ---------- névsorok (a verseny csapatai a nevezési lista alapján) ----------
insert into public.scrim_rosters (team, steamid, name) values
  ('ANF', '76561199314531937', 'DAVX'),
  ('ANF', '76561199236286805', 'hörcsög'),
  ('ANF', '76561199881405772', 'Zotyaa'),
  ('ANF', '76561198017451937', 'cheesecakekf'),
  ('ANF', '76561198747604995', '-swexN'),
  ('ANF', '76561199193157896', 'fire201111'),
  ('ANF', '76561199433986255', 'Mate'),
  ('CCNA Certified Fraggers', '76561198160577868', 'TARNI'),
  ('CCNA Certified Fraggers', '76561198281218221', 'StephanOP28'),
  ('CCNA Certified Fraggers', '76561198356985731', 'Demon'),
  ('CCNA Certified Fraggers', '76561199261133498', 'NViktor'),
  ('CCNA Certified Fraggers', '76561198798921166', 'hans'),
  ('drift', '76561198864345814', 'summertime'),
  ('drift', '76561199096931148', 'marci.'),
  ('drift', '76561199445504132', 'Rossi'),
  ('drift', '76561198625934893', 'gaber'),
  ('drift', '76561198873430003', 'zaqrol'),
  ('knb miracles', '76561199232999817', 'Miracle'),
  ('knb miracles', '76561199625188003', 'Koxy'),
  ('knb miracles', '76561198720813769', 'Pacal Feri'),
  ('knb miracles', '76561199656883036', 'Peterfi'),
  ('knb miracles', '76561198676669340', 'Totenkopf'),
  ('knb miracles', '76561198117686725', 'Bazsi_gaming'),
  ('MC Isti Fan Club', '76561199542061166', 'Zsolvi56'),
  ('MC Isti Fan Club', '76561199143155439', 'z3tike'),
  ('MC Isti Fan Club', '76561198308912912', 'regar111_'),
  ('MC Isti Fan Club', '76561199746393997', 'bonyee'),
  ('MC Isti Fan Club', '76561199213433083', 'milanvok._.'),
  ('MC Isti Fan Club', '76561199012395366', 'yoshiki68'),
  ('Perui pánsíposok', '76561199467923849', 'finfiassist'),
  ('Perui pánsíposok', '76561198682946967', 'ddani'),
  ('Perui pánsíposok', '76561198304168342', 'corleone'),
  ('Perui pánsíposok', '76561199819217047', 'Benjyfv'),
  ('Perui pánsíposok', '76561199833898466', 'cryox'),
  ('Musor drop', '76561199221188248', 'itob.'),
  ('Musor drop', '76561199121790969', 'Thángosz'),
  ('Musor drop', '76561199106239708', 'kisspatrik0809'),
  ('Musor drop', '76561199510796083', 'kr1sykhee'),
  ('Musor drop', '76561199006825239', 'ferkatsu'),
  ('Musor drop', '76561199435135654', 'Mr_fóka'),
  ('Musor drop', '76561199633974916', 'fulkrum.'),
  ('NSG', '76561199148355413', 'NSG Saman'),
  ('NSG', '76561198759712640', '.9txe'),
  ('NSG', '76561199435917975', 'NSG Matyi'),
  ('NSG', '76561199078887949', 'NSG Koti'),
  ('NSG', '76561199376500615', 'NSG Monster enjoyer'),
  ('NSG', '76561198692796827', 'NSG Tekergo'),
  ('NSG', '76561199662360869', 'cld_5'),
  ('One Tooth Team', '76561199158253047', 'BabBalázs'),
  ('One Tooth Team', '76561199158062254', 'Milka'),
  ('One Tooth Team', '76561199015847761', 'Batman'),
  ('One Tooth Team', '76561199064658440', 'Szultán'),
  ('One Tooth Team', '76561199788293997', 'Jonkler'),
  ('PatyiShock', '76561199227653421', 'robeey0913'),
  ('PatyiShock', '76561198934250452', 'zoli0217'),
  ('PatyiShock', '76561199758757122', 'eagl18'),
  ('PatyiShock', '76561199067088564', 'daniel_free'),
  ('PatyiShock', '76561198119455466', 'bigamer69'),
  ('PatyiShock', '76561198972446877', 'acsqty'),
  ('Rumogló FC', '76561198294689504', 'Terciusz'),
  ('Rumogló FC', '76561198392794640', 'komoyl'),
  ('Rumogló FC', '76561199121381808', 'BenceHUN1'),
  ('Rumogló FC', '76561199438018441', 'londboy'),
  ('Rumogló FC', '76561198797555226', 'r0L1'),
  ('Rumogló FC', '76561198214247736', '_Sass_'),
  ('Spray & Pray (S&P)', '76561199481128865', 'Libero'),
  ('Spray & Pray (S&P)', '76561199817726112', 'madveeee.'),
  ('Spray & Pray (S&P)', '76561199186366362', 'Najdzsi'),
  ('Spray & Pray (S&P)', '76561198765604493', 'Micu'),
  ('Spray & Pray (S&P)', '76561199277731896', 'XTENET7'),
  ('Spray & Pray (S&P)', '76561197963174033', 'Vinecz'),
  ('Spray & Pray (S&P)', '76561199387809192', 'abeeel'),
  ('Tel-Aviv ESL', '76561199242191990', 'treviscock'),
  ('Tel-Aviv ESL', '76561199440991274', 'mate'),
  ('Tel-Aviv ESL', '76561198362507334', 'ArthasHUN'),
  ('Tel-Aviv ESL', '76561198943460097', 'miskamestr'),
  ('Tel-Aviv ESL', '76561199856033057', 'hosszunev'),
  ('ÜssFuss!', '76561198405503228', 'ago'),
  ('ÜssFuss!', '76561198439432920', 'abya'),
  ('ÜssFuss!', '76561199123788050', 'z4andorz4'),
  ('ÜssFuss!', '76561199499144116', 'gerikehh'),
  ('ÜssFuss!', '76561199814506951', 'billionaire')
on conflict (team, steamid) do nothing;
