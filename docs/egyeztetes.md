# Egyeztetés, értesítések, Bajnokság oldal – beállítás

Új oldalak:
- `/egyeztetes/` – meccsenkénti chat a két csapatkapitány és a szervezők között, időpont-javaslattal és szervezői jóváhagyással
- `/bajnoksag/` – svájci ágrajz, tabella (Buchholz), LoL-csoportok, meccs- és játékosstatisztikák
- `/admin/bajnoksag/` – kapitányok kezelése, MatchZy CSV feltöltése
- telepíthető app (PWA) push-értesítésekkel

## 1. SQL (Supabase → SQL Editor)
1. `supabase/frissites_10_egyeztetes.sql` – egészben, Run
2. `supabase/frissites_11_statisztika.sql` – egészben, Run (az eddigi meccsek statisztikáját is betölti)

## 2. Edge Function: `ertesito`
Supabase → Edge Functions → Deploy new function → név: `ertesito` → a `supabase/functions/ertesito/index.ts` tartalma.
A függvény beállításainál a **Verify JWT** legyen KIKAPCSOLVA (a hívást a titkos kulcs védi).

Secrets (Edge Functions → Secrets):
- `ERTESITO_SECRET` – hosszú véletlen szöveg
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` – a push kulcspár
- `VAPID_SUBJECT` – `mailto:<szervezői e-mail>`

## 3. Az adatbázis és a függvény összekötése (SQL Editor)
```sql
insert into private.app_config (key, value) values
  ('ertesito_url', 'https://<projekt>.supabase.co/functions/v1/ertesito'),
  ('ertesito_secret', '<ugyanaz, mint az ERTESITO_SECRET>')
on conflict (key) do update set value = excluded.value;
```
A pg_net bővítmény a scrim-időzítő miatt már be van kapcsolva.

## 4. Kapitányok
`/admin/bajnoksag/` → Csapatkapitányok. Amíg egy csapatnál nincs kapitány, a csapat minden nevezett tagja írhat a chatbe.

## 5. iPhone
Az értesítéshez az oldalt a Safariban a **Megosztás → Hozzáadás a főképernyőhöz** menüvel telepíteni kell (iOS 16.4+), és a telepített appban kell bekapcsolni az értesítéseket. Androidon a Chrome-ban elég bekapcsolni.
