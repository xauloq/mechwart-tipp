-- =====================================================================
--  MECHWART – meccsstatisztikák (MatchZy CSV) a bajnokság oldalhoz
--  Futtatás: Supabase → SQL Editor → az egész fájl → Run. Többször is lefuttatható.
--  Új meccs statisztikáját a szervezői felületen (Szervezés → Statisztika) lehet feltölteni CSV-ből.
-- =====================================================================
create table if not exists public.match_stats (
  match_id  text not null references public.matches(id) on delete cascade,
  steamid   text not null,
  team      text not null,
  name      text not null,
  kills int not null default 0, deaths int not null default 0, assists int not null default 0, damage int not null default 0,
  hs int not null default 0, k2 int not null default 0, k3 int not null default 0, k4 int not null default 0, k5 int not null default 0,
  entry_count int not null default 0, entry_wins int not null default 0, util_dmg int not null default 0, flashed int not null default 0,
  v1_count int not null default 0, v1_wins int not null default 0, v2_count int not null default 0, v2_wins int not null default 0,
  shots int not null default 0, hits int not null default 0,
  primary key (match_id, steamid)
);
alter table public.match_stats enable row level security;
revoke all on public.match_stats from anon, authenticated;
grant select on public.match_stats to anon, authenticated;
drop policy if exists stats_read on public.match_stats;
create policy stats_read on public.match_stats for select to anon, authenticated using (true);

-- szervező: egy meccs statisztikájának cseréje (a CSV sorai JSON-ként)
create or replace function private.stats_upload(p_match text, p_rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.is_admin() then raise exception 'Csak szervező tölthet fel statisztikát.'; end if;
  if not exists (select 1 from public.matches where id = p_match) then raise exception 'Nincs ilyen meccs: %', p_match; end if;
  delete from public.match_stats where match_id = p_match;
  insert into public.match_stats (match_id, steamid, team, name, kills, deaths, assists, damage, hs, k2, k3, k4, k5,
    entry_count, entry_wins, util_dmg, flashed, v1_count, v1_wins, v2_count, v2_wins, shots, hits)
  select p_match, r->>'steamid64', r->>'team', r->>'name',
    (r->>'kills')::int, (r->>'deaths')::int, (r->>'assists')::int, (r->>'damage')::int, (r->>'head_shot_kills')::int,
    (r->>'enemy2ks')::int, (r->>'enemy3ks')::int, (r->>'enemy4ks')::int, (r->>'enemy5ks')::int,
    (r->>'entry_count')::int, (r->>'entry_wins')::int, (r->>'utility_damage')::int, (r->>'enemies_flashed')::int,
    (r->>'v1_count')::int, (r->>'v1_wins')::int, (r->>'v2_count')::int, (r->>'v2_wins')::int,
    coalesce((r->>'shots_fired_total')::int, 0), coalesce((r->>'shots_on_target_total')::int, 0)
  from jsonb_array_elements(p_rows) r
  where lower(coalesce(r->>'team', '')) <> 'spectator';
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.stats_upload(p_match text, p_rows jsonb) returns int
  language sql security invoker set search_path = '' as $$ select private.stats_upload(p_match, p_rows) $$;
revoke all on function private.stats_upload(text, jsonb), public.stats_upload(text, jsonb) from public, anon;
grant execute on function private.stats_upload(text, jsonb), public.stats_upload(text, jsonb) to authenticated;

-- eddigi meccsek (1. kör, 2. kör 204–207, 3. kör 306) – a hiányzókat a szervezői felületen lehet pótolni
insert into public.match_stats (match_id, steamid, team, name, kills, deaths, assists, damage, hs, k2, k3, k4, k5,
  entry_count, entry_wins, util_dmg, flashed, v1_count, v1_wins, v2_count, v2_wins, shots, hits)
select v.* from (values
  ('cs-r1-101','76561199078887949','NSG','NSG Koti',11,15,3,1383,7,2,0,0,0,7,5,52,8,0,0,0,0,229,46),
  ('cs-r1-101','76561199435917975','NSG','NSG Matyi',10,16,1,1169,4,0,1,1,0,3,2,0,0,2,0,0,0,227,48),
  ('cs-r1-101','76561198759712640','NSG','.9txe',8,15,1,1040,2,3,0,0,0,1,0,0,0,0,0,1,1,136,36),
  ('cs-r1-101','76561199148355413','NSG','NSG Saman',8,16,4,1062,5,2,0,0,0,4,1,1,5,0,0,1,1,169,31),
  ('cs-r1-101','76561199376500615','NSG','NSG Monster enjoyer',6,16,1,947,3,1,0,0,0,2,2,57,3,1,0,1,0,204,31),
  ('cs-r1-101','76561198797555226','Rumogló FC','r0L1',22,8,5,2057,12,3,1,1,0,4,2,41,11,2,1,0,0,286,74),
  ('cs-r1-101','76561198392794640','Rumogló FC','komoyl',21,9,2,2026,9,5,2,0,0,0,0,92,8,1,0,1,1,238,70),
  ('cs-r1-101','76561198294689504','Rumogló FC','Terciusz',17,7,8,1594,7,2,2,0,0,6,3,125,2,0,0,0,0,230,51),
  ('cs-r1-101','76561199121381808','Rumogló FC','BenceHUN1',11,8,3,1175,4,3,0,0,0,2,0,67,0,0,0,1,1,173,40),
  ('cs-r1-101','76561199438018441','Rumogló FC','londboy',6,12,8,1052,3,0,1,0,0,5,2,151,15,0,0,0,0,145,39),
  ('cs-r1-102','76561199186366362','Spray and Pray','Najdzsi',16,14,7,1747,7,3,2,0,0,3,2,3,13,1,1,0,0,280,69),
  ('cs-r1-102','76561199817726112','Spray and Pray','madveeee.',14,17,7,1562,5,4,0,0,0,5,2,41,0,1,0,1,0,257,50),
  ('cs-r1-102','76561198765604493','Spray and Pray','Micu',13,18,5,1365,5,4,0,0,0,6,4,0,0,1,0,1,0,262,50),
  ('cs-r1-102','76561199481128865','Spray and Pray','Libero',12,16,4,1349,7,3,0,0,0,2,2,49,16,1,0,0,0,236,45),
  ('cs-r1-102','76561199277731896','Spray and Pray','XTENET7',3,16,4,595,1,0,0,0,0,3,0,0,1,0,0,0,0,189,23),
  ('cs-r1-102','76561198873430003','drift','zaqrol',27,11,7,2497,12,2,1,2,1,4,1,52,0,2,1,1,1,377,86),
  ('cs-r1-102','76561198864345814','drift','summertime',26,12,8,2645,13,5,2,0,1,6,4,13,4,1,1,1,0,281,69),
  ('cs-r1-102','76561199096931148','drift','marci.',11,11,8,1435,3,1,0,0,0,2,1,132,7,0,0,0,0,201,45),
  ('cs-r1-102','76561199445504132','drift','Rossi',9,13,4,898,3,3,0,0,0,1,1,19,1,0,0,1,0,199,32),
  ('cs-r1-102','76561198625934893','drift','gaber',8,11,6,1045,6,2,0,0,0,6,2,45,3,0,0,0,0,229,35),
  ('cs-r1-103','76561198682946967','Perui pánsíposok','ddani',8,10,0,947,4,1,0,0,0,0,0,0,2,0,0,0,0,75,24),
  ('cs-r1-103','76561199467923849','Perui pánsíposok','finfiassist',8,13,2,872,5,2,0,0,0,4,1,0,4,0,0,0,0,140,34),
  ('cs-r1-103','76561199819217047','Perui pánsíposok','Benjyfv',5,13,2,652,0,1,0,0,0,4,2,20,6,0,0,1,0,124,28),
  ('cs-r1-103','76561198304168342','Perui pánsíposok','corleone',4,14,1,681,2,0,0,0,0,3,1,35,7,0,0,0,0,102,20),
  ('cs-r1-103','76561199833898466','Perui pánsíposok','cryox',2,13,2,612,1,0,0,0,0,3,0,0,5,0,0,0,0,104,24),
  ('cs-r1-103','76561199440991274','Tel-Aviv ESL','mate',22,3,4,1871,10,5,3,0,0,1,1,125,0,0,0,0,0,208,66),
  ('cs-r1-103','76561199856033057','Tel-Aviv ESL','hosszunev',14,7,2,1475,5,4,0,0,0,4,3,31,3,0,0,0,0,207,51),
  ('cs-r1-103','76561198943460097','Tel-Aviv ESL','miskamestr',10,7,2,1009,1,4,0,0,0,4,3,0,5,0,0,0,0,134,26),
  ('cs-r1-103','76561198362507334','Tel-Aviv ESL','ArthasHUN',9,5,5,1048,3,1,0,0,0,2,1,130,2,0,0,0,0,193,27),
  ('cs-r1-103','76561199242191990','Tel-Aviv ESL','treviscock',8,5,5,1137,4,2,0,0,0,3,2,20,0,0,0,0,0,202,35),
  ('cs-r1-104','76561199401636295','ANF','DAVX',10,13,3,1292,8,3,0,0,0,1,0,0,10,1,0,1,0,255,36),
  ('cs-r1-104','76561199433986255','ANF','Mate',7,14,2,671,3,0,1,0,0,1,0,1,2,0,0,0,0,89,24),
  ('cs-r1-104','76561199236286805','ANF','hörcsög',6,14,4,816,2,1,0,0,0,8,3,0,3,0,0,0,0,99,25),
  ('cs-r1-104','76561198017451937','ANF','cheesecakekf',5,13,1,480,3,2,0,0,0,0,0,0,3,0,0,0,0,178,18),
  ('cs-r1-104','76561198650686393','ANF','Shadow',3,12,2,546,1,1,0,0,0,4,1,0,9,0,0,2,0,99,26),
  ('cs-r1-104','76561199758757122','PatyiShock','eagl18',23,4,1,1786,14,4,3,0,0,7,6,0,0,0,0,1,1,146,45),
  ('cs-r1-104','76561199067088564','PatyiShock','daniel_free',14,6,6,1463,12,3,1,0,0,4,2,9,8,0,0,0,0,225,38),
  ('cs-r1-104','76561198119455466','PatyiShock','bigamer69',12,8,9,1542,1,3,0,0,0,2,1,105,1,0,0,0,0,181,53),
  ('cs-r1-104','76561198934250452','PatyiShock','zoli0217',9,5,4,1078,2,3,0,0,0,1,1,118,3,0,0,0,0,163,36),
  ('cs-r1-104','76561199227653421','PatyiShock','robeey0913',7,8,4,826,3,1,0,0,0,0,0,47,3,0,0,0,0,140,25),
  ('cs-r1-105','76561199143155439','MC Isti Fan Club','z3tike',38,15,4,3589,14,10,4,0,0,5,5,130,6,1,0,1,1,564,116),
  ('cs-r1-105','76561199542061166','MC Isti Fan Club','Zsolvi56',14,17,12,2180,6,2,0,0,0,4,3,181,4,0,0,1,0,329,72),
  ('cs-r1-105','76561199746393997','MC Isti Fan Club','bonyee',13,20,5,1204,4,1,1,0,0,6,2,59,0,1,0,3,1,176,43),
  ('cs-r1-105','76561198308912912','MC Isti Fan Club','regar111_',12,19,6,1749,5,1,1,0,0,4,1,141,8,0,0,1,0,364,66),
  ('cs-r1-105','76561199213433083','MC Isti Fan Club','milanvok._.',12,21,7,1692,4,3,0,0,0,5,3,30,2,2,0,0,0,202,60),
  ('cs-r1-105','76561199510796083','Musor drop','kr1sykhee',22,16,5,2100,13,5,2,0,0,2,1,27,6,1,1,0,0,293,66),
  ('cs-r1-105','76561199106239708','Musor drop','kisspatrik0809',19,19,4,1921,11,1,1,1,0,6,3,43,4,1,1,1,0,234,61),
  ('cs-r1-105','76561199006825239','Musor drop','ferkatsu',17,18,2,1467,7,2,1,1,0,4,1,10,1,0,0,0,0,316,58),
  ('cs-r1-105','76561199121790969','Musor drop','Thángosz',16,19,13,2175,3,4,1,0,0,9,3,41,1,3,2,0,0,422,99),
  ('cs-r1-105','76561199221188248','Musor drop','itob.',16,18,7,2169,5,1,1,0,0,3,2,0,0,1,0,0,0,392,82),
  ('cs-r1-106','76561199064658440','One Tooth Team','Szultán',22,17,4,2321,14,3,1,1,0,6,4,85,7,1,1,0,0,161,47),
  ('cs-r1-106','76561199015847761','One Tooth Team','Batman',15,19,5,1689,3,2,2,0,0,2,1,0,2,0,0,0,0,206,63),
  ('cs-r1-106','76561199158062254','One Tooth Team','Milka',15,19,1,1213,6,1,1,0,0,4,1,0,1,1,1,0,0,138,35),
  ('cs-r1-106','76561199158253047','One Tooth Team','BabBalázs',13,18,6,1700,5,2,0,0,0,10,4,24,4,0,0,1,0,203,63),
  ('cs-r1-106','76561199788293997','One Tooth Team','Jonkler',8,18,5,1138,5,1,0,0,0,2,1,43,5,0,0,0,0,188,37),
  ('cs-r1-106','76561199232999817','knb miracles','Miracle',38,12,4,3341,15,6,3,1,1,8,7,0,8,0,0,0,0,425,87),
  ('cs-r1-106','76561198720813769','knb miracles','Pacal Feri',18,14,4,2156,7,3,1,0,0,2,1,38,0,0,0,0,0,273,74),
  ('cs-r1-106','76561199625188003','knb miracles','Koxy',16,16,4,1777,8,2,1,0,0,7,3,0,0,0,0,1,0,219,51),
  ('cs-r1-106','76561198117686725','knb miracles','Bazsi_gaming',9,15,9,1251,2,2,0,0,0,3,1,25,6,1,0,0,0,224,45),
  ('cs-r1-106','76561199656883036','knb miracles','Peterfi',9,17,4,1250,3,1,0,0,0,4,1,47,0,1,0,2,0,178,51),
  ('cs-r1-107','76561198160577868','CCNA Certified Fraggers','TARNI',34,12,6,3085,19,6,3,2,0,6,4,209,6,0,0,2,0,423,87),
  ('cs-r1-107','76561198798921166','CCNA Certified Fraggers','hans',26,12,5,2153,17,2,3,0,2,8,3,183,12,0,0,2,1,253,60),
  ('cs-r1-107','76561198281218221','CCNA Certified Fraggers','StephanOP28',12,16,8,1292,5,2,1,0,0,3,1,180,0,1,0,0,0,179,37),
  ('cs-r1-107','76561198356985731','CCNA Certified Fraggers','Demon',10,13,9,1704,7,1,1,0,0,4,3,380,6,0,0,0,0,194,39),
  ('cs-r1-107','76561199261133498','CCNA Certified Fraggers','NViktor',3,17,7,748,1,0,0,0,0,1,0,26,0,0,0,0,0,157,33),
  ('cs-r1-107','76561199123788050','ÜssFuss','z4andorz4',20,18,4,1760,11,3,2,1,0,5,3,0,4,0,0,1,1,217,49),
  ('cs-r1-107','76561199499144116','ÜssFuss','gerikehh',18,17,5,2007,13,3,1,0,0,2,1,67,5,0,0,0,0,310,75),
  ('cs-r1-107','76561198439432920','ÜssFuss','abya',12,16,7,1669,5,3,0,0,0,5,3,422,1,0,0,2,0,255,37),
  ('cs-r1-107','76561199814506951','ÜssFuss','billionaire',10,20,7,1289,5,0,0,0,0,5,4,0,0,1,0,0,0,184,53),
  ('cs-r1-107','76561198405503228','ÜssFuss','ago',8,17,6,1050,1,1,1,0,0,5,0,0,0,0,0,1,0,186,40),
  ('cs-r2-204','76561199433986255','ANF','Mate',15,16,2,1441,8,1,0,1,1,5,3,0,2,2,0,0,0,191,46),
  ('cs-r2-204','76561199236286805','ANF','hörcsög',13,15,3,1651,4,2,1,0,0,4,1,6,0,0,0,0,0,156,60),
  ('cs-r2-204','76561199401636295','ANF','DAVX',12,15,5,1418,6,3,0,0,0,4,1,0,0,0,0,0,0,306,54),
  ('cs-r2-204','76561198017451937','ANF','cheesecakekf',8,14,2,1007,4,2,0,0,0,1,0,77,2,2,0,1,0,167,37),
  ('cs-r2-204','76561198747604995','ANF','-swexN',7,17,2,916,3,2,0,0,0,4,1,0,3,1,0,1,0,159,36),
  ('cs-r2-204','76561199143155439','MC Isti Fan Club','z3tike',32,12,8,3195,19,5,4,1,0,3,3,225,7,0,0,1,1,349,79),
  ('cs-r2-204','76561199213433083','MC Isti Fan Club','milanvok._.',15,11,5,1517,5,3,1,0,0,3,2,21,2,1,1,1,0,211,49),
  ('cs-r2-204','76561198308912912','MC Isti Fan Club','regar111_',13,12,6,1519,3,4,0,0,0,4,3,305,2,1,1,0,0,249,48),
  ('cs-r2-204','76561199542061166','MC Isti Fan Club','Zsolvi56',9,11,4,1078,4,1,0,0,0,5,2,127,1,0,0,2,0,166,29),
  ('cs-r2-204','76561199746393997','MC Isti Fan Club','bonyee',8,10,3,633,2,2,0,0,0,3,2,70,1,1,1,1,1,101,22),
  ('cs-r2-205','76561199833898466','Perui pánsíposok','cryox',14,16,2,1328,7,1,1,0,0,4,2,0,7,0,0,1,0,417,52),
  ('cs-r2-205','76561199819217047','Perui pánsíposok','Benjyfv',10,14,2,1443,6,2,0,0,0,1,0,0,8,0,0,2,0,221,53),
  ('cs-r2-205','76561199467923849','Perui pánsíposok','finfiassist',8,15,4,1007,8,2,0,0,0,6,2,0,6,0,0,0,0,129,26),
  ('cs-r2-205','76561198682946967','Perui pánsíposok','ddani',6,15,1,775,4,1,0,0,0,2,0,0,0,2,0,0,0,123,22),
  ('cs-r2-205','76561198304168342','Perui pánsíposok','corleone',3,15,1,335,2,1,0,0,0,3,0,0,4,1,1,0,0,97,11),
  ('cs-r2-205','76561199123788050','ÜssFuss','z4andorz4',21,6,2,2052,13,3,1,2,0,2,2,40,2,1,0,1,1,209,61),
  ('cs-r2-205','76561198405503228','ÜssFuss','ago',17,5,3,1581,5,4,1,0,0,4,3,0,1,0,0,0,0,224,64),
  ('cs-r2-205','76561199499144116','ÜssFuss','gerikehh',15,13,8,1794,5,3,1,1,0,6,5,47,2,0,0,0,0,151,41),
  ('cs-r2-205','76561198439432920','ÜssFuss','abya',11,8,5,1057,7,1,1,0,0,2,1,24,1,0,0,1,1,218,33),
  ('cs-r2-205','76561199814506951','ÜssFuss','billionaire',11,9,3,1025,3,3,0,0,0,2,1,10,0,0,0,0,0,171,35),
  ('cs-r2-206','76561198797555226','Rumogló FC','r0L1',28,11,5,2740,15,3,3,2,0,7,5,0,19,0,0,0,0,352,88),
  ('cs-r2-206','76561198392794640','Rumogló FC','komoyl',27,9,4,2566,11,7,2,1,0,1,1,134,8,1,1,2,1,237,74),
  ('cs-r2-206','76561198294689504','Rumogló FC','Terciusz',13,10,8,1490,6,5,0,0,0,5,2,23,4,0,0,0,0,205,48),
  ('cs-r2-206','76561199438018441','Rumogló FC','londboy',5,13,6,839,1,0,1,0,0,1,0,152,6,1,0,1,0,82,22),
  ('cs-r2-206','76561198214247736','Rumogló FC','_Sass_',4,12,8,614,0,0,0,0,0,5,1,1,11,0,0,0,0,163,27),
  ('cs-r2-206','76561199186366362','Spray & Pray (S&P)','Najdzsi',21,14,2,2044,8,6,2,0,0,3,3,8,11,2,0,0,0,336,57),
  ('cs-r2-206','76561198765604493','Spray & Pray (S&P)','Micu',11,15,7,1491,4,3,0,0,0,10,5,6,0,0,0,0,0,249,59),
  ('cs-r2-206','76561197963174033','Spray & Pray (S&P)','Vinecz',10,17,1,1123,5,4,0,0,0,1,0,72,2,0,0,1,0,191,38),
  ('cs-r2-206','76561199817726112','Spray & Pray (S&P)','madveeee.',9,15,5,1015,2,1,0,0,0,2,2,104,4,0,0,2,1,182,35),
  ('cs-r2-206','76561199277731896','Spray & Pray (S&P)','XTENET7',4,16,4,526,2,0,0,0,0,3,0,0,0,0,0,0,0,126,19),
  ('cs-r2-207','76561198160577868','CCNA Certified Fraggers','TARNI',17,15,6,2060,11,4,1,1,0,5,2,254,2,0,0,3,1,361,60),
  ('cs-r2-207','76561198281218221','CCNA Certified Fraggers','StephanOP28',11,16,3,1185,6,2,0,0,0,2,1,34,0,0,0,1,0,191,40),
  ('cs-r2-207','76561198798921166','CCNA Certified Fraggers','hans',11,15,4,1040,2,3,1,0,0,8,2,150,8,1,0,0,0,177,33),
  ('cs-r2-207','76561199261133498','CCNA Certified Fraggers','NViktor',10,14,3,1131,4,3,0,0,0,0,0,0,0,0,0,1,0,204,42),
  ('cs-r2-207','76561198356985731','CCNA Certified Fraggers','Demon',7,15,10,1130,4,1,0,0,0,2,1,356,4,2,0,0,0,128,26),
  ('cs-r2-207','76561199232999817','knb miracles','Miracle',30,5,3,2882,9,5,5,0,0,6,6,86,1,3,3,1,0,151,49),
  ('cs-r2-207','76561199656883036','knb miracles','Peterfi',15,13,3,1388,9,4,0,0,0,2,2,0,1,0,0,0,0,147,42),
  ('cs-r2-207','76561198720813769','knb miracles','Pacal Feri',12,13,1,1081,4,2,1,0,0,3,1,138,0,0,0,0,0,131,29),
  ('cs-r2-207','76561199625188003','knb miracles','Koxy',10,14,7,1338,2,0,1,0,0,3,1,33,2,1,0,0,0,205,43),
  ('cs-r2-207','76561198117686725','knb miracles','Bazsi_gaming',7,12,4,869,4,0,0,0,0,3,1,0,0,0,0,0,0,209,34),
  ('cs-r3-306','76561199221188248','Musor drop','itob.',16,5,6,1354,5,4,0,0,0,2,1,28,1,0,0,0,0,203,52),
  ('cs-r3-306','76561199510796083','Musor drop','kr1sykhee',15,12,6,1703,7,0,1,0,0,4,4,0,6,0,0,0,0,178,42),
  ('cs-r3-306','76561199121790969','Musor drop','Thángosz',14,9,7,1390,5,3,0,0,0,1,1,20,5,0,0,1,1,226,50),
  ('cs-r3-306','76561199106239708','Musor drop','kisspatrik0809',13,9,6,1123,6,2,1,0,0,5,2,0,2,1,0,0,0,193,43),
  ('cs-r3-306','76561199006825239','Musor drop','ferkatsu',11,10,9,1537,4,2,1,0,0,4,3,0,2,0,0,0,0,192,54),
  ('cs-r3-306','76561198439432920','ÜssFuss','abya',12,12,0,1325,5,3,0,1,0,4,3,82,2,0,0,2,0,88,23),
  ('cs-r3-306','76561199123788050','ÜssFuss','z4andorz4',11,14,2,1349,7,2,0,1,0,6,1,0,3,0,0,0,0,114,43),
  ('cs-r3-306','76561199499144116','ÜssFuss','gerikehh',10,15,2,1144,7,0,1,0,0,3,0,27,7,2,1,0,0,134,31),
  ('cs-r3-306','76561198405503228','ÜssFuss','ago',6,15,1,599,3,1,0,0,0,3,1,0,0,0,0,1,0,95,26),
  ('cs-r3-306','76561199814506951','ÜssFuss','billionaire',5,14,4,814,2,1,0,0,0,0,0,47,4,0,0,0,0,138,30)
) v(match_id, steamid, team, name, kills, deaths, assists, damage, hs, k2, k3, k4, k5, entry_count, entry_wins, util_dmg, flashed, v1_count, v1_wins, v2_count, v2_wins, shots, hits)
where exists (select 1 from public.matches m where m.id = v.match_id)
on conflict (match_id, steamid) do nothing;
