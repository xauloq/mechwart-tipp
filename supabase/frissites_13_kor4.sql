-- =====================================================================
--  MECHWART TIPPVERSENY – 13. frissítés: CS2 svájci 4. kör (jan. 16–17.)
--  Futtasd a Supabase SQL Editorban. Többször is lefuttatható.
-- =====================================================================

-- 1) A 4. kör meccsei. A tippelés a kezdéskor zárul.
--    Erőnyerő: Perui pánsíposok (a weboldal kódjában van megadva, nem meccs).
--    A knb miracles kizárva: a korábbi eredményei megmaradnak.
insert into public.matches (id, game, round, format, team1, team2, kickoff, points) values
  ('cs-r4-406', 'cs2', 'Svájci 4. kör', 'Bo1', 'ÜssFuss!',                'ANF',            '2027-01-16 16:00+01', 1),
  ('cs-r4-405', 'cs2', 'Svájci 4. kör', 'Bo1', 'CCNA Certified Fraggers', 'One Tooth Team', '2027-01-16 17:15+01', 1),
  ('cs-r4-404', 'cs2', 'Svájci 4. kör', 'Bo1', 'Spray & Pray (S&P)',      'NSG',            '2027-01-16 18:30+01', 1),
  ('cs-r4-403', 'cs2', 'Svájci 4. kör', 'Bo1', 'MC Isti Fan Club',        'Tel-Aviv ESL',   '2027-01-17 16:00+01', 1),
  ('cs-r4-402', 'cs2', 'Svájci 4. kör', 'Bo1', 'Musor drop',              'PatyiShock',     '2027-01-17 17:15+01', 1),
  ('cs-r4-401', 'cs2', 'Svájci 4. kör', 'Bo1', 'drift',                   'Rumogló FC',     '2027-01-17 18:30+01', 1)
on conflict (id) do update set
  team1 = excluded.team1, team2 = excluded.team2, kickoff = excluded.kickoff, round = excluded.round;

-- 2) Névsorok a szerverautomatizáláshoz (a csapatok.js szerint, dec. 25.).
--    Új: drift gaber és zaqrol új fiókja, ANF ferenc és DAVX második fiókja.
delete from public.scrim_rosters
 where (team, steamid) in (('drift', '76561198625934893'), ('drift', '76561198873430003'));

insert into public.scrim_rosters (team, steamid, name) values
  ('ANF', '76561199314531937', 'DAVX'),
  ('ANF', '76561199236286805', 'hörcsög'),
  ('ANF', '76561199881405772', 'Zotyaa'),
  ('ANF', '76561198017451937', 'cheesecakekf'),
  ('ANF', '76561198747604995', '-swexN'),
  ('ANF', '76561199193157896', 'fire201111'),
  ('ANF', '76561199433986255', 'Mate'),
  ('ANF', '76561198384564838', 'ferenc'),
  ('ANF', '76561199401636295', 'DAVX'),
  ('CCNA Certified Fraggers', '76561198160577868', 'TARNI'),
  ('CCNA Certified Fraggers', '76561198281218221', 'StephanOP28'),
  ('CCNA Certified Fraggers', '76561198356985731', 'Demon'),
  ('CCNA Certified Fraggers', '76561199261133498', 'NViktor'),
  ('CCNA Certified Fraggers', '76561198798921166', 'hans'),
  ('drift', '76561198864345814', 'summertime'),
  ('drift', '76561199096931148', 'marci.'),
  ('drift', '76561199445504132', 'Rossi'),
  ('drift', '76561198593261028', 'gaber'),
  ('drift', '76561199141708101', 'zaqrol'),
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
  ('Rumogló FC', '76561198851205296', 'Mateskio'),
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

on conflict (team, steamid) do update set name = excluded.name;

-- ellenőrzés
select id, team1, team2, kickoff at time zone 'Europe/Budapest' as kezdes
  from public.matches where id like 'cs-r4-%' order by kickoff;
