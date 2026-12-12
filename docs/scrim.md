# Scrimek – beállítás

Gyakorlómeccsek foglalása a versenyszerverre. A csapatok a `/scrim/` oldalon foglalnak, a szerver a kezdés előtt 10 perccel magától betölti a meccset, a sáv végén pedig lezárja, és visszaállítja a versenyjelszót.

## Hogyan működik

1. Egy csapattag lefoglal egy szabad sávot. A foglalás kétféle lehet:
   - **nyitott:** bármelyik csapat elfogadhatja;
   - **kihívás:** egy konkrét csapatnak szól, nekik kell elfogadniuk.
2. Elfogadás után mindkét csapat az oldalon látja a `connect …; password …` sort. A jelszó minden scrimhez új.
3. A kezdés előtt 10 perccel az időzítő a DatHost API-n keresztül kiadja a szervernek ezeket a parancsokat:
   - `css_endmatch`
   - `sv_password <egyszeri jelszó>`
   - `matchzy_loadmatch_url <meccsfájl az oldalunkról>`

   A meccsfájlban csak a két csapat nevezett játékosai szerepelnek, és a szervezők nézőként.
4. A sáv végén: `css_endmatch`, majd `sv_password <versenyjelszó>`.
5. Az el nem fogadott foglalás a kezdéskor magától törlődik.

**Lezárt napokon** (meccsnapok) nem lehet foglalni. Ha egy már lefoglalt napot utólag zársz le, a scrim a kezdéskor lemondódik, és nem nyúl a szerverhez.

## Beállítás lépésről lépésre

### 1. Adatbázis
Supabase → SQL Editor → New query → a `supabase/frissites_8_scrim.sql` teljes tartalma → Run.
Ez létrehozza a táblákat és a függvényeket, és betölti a 14 csapat névsorát a nevezési lista alapján. A foglalás alapból **ki van kapcsolva**.

### 2. A DatHost API ellenőrzése
Az API a DatHost-fiók e-mail-címével és jelszavával azonosít.

**Gyors próba:**
1. Nyisd meg böngészőben: <https://dathost.net/api/0.1/game-servers>
2. A felugró ablakba írd be a DatHost e-mailedet és jelszavadat.

Ha egy JSON-listát látsz a szerverrel, az API működik.

Ha Google-fiókkal lépsz be a DatHostra, és nincs külön jelszavad, a DatHost fiókbeállításainál állíts be egy jelszót.

### 3. Az Edge Function telepítése
1. Supabase → Edge Functions → Deploy a new function → Via Editor. Név: `scrim`.
2. Tartalma: a `supabase/functions/scrim/index.ts` fájl.
3. A függvény beállításainál a **Verify JWT** (Enforce JWT verification) legyen **kikapcsolva**. A függvény maga ellenőrzi a hívókat.

### 4. Titkok
Supabase → Edge Functions → Secrets:

| Név | Érték |
|---|---|
| `DATHOST_EMAIL` | a DatHost-fiók e-mail-címe |
| `DATHOST_PASSWORD` | a DatHost-fiók jelszava |
| `DATHOST_SERVER_ID` | `6adf6d55c17048353fb70fba` |
| `SERVER_PASSWORD` | a versenyszerver rendes jelszava (scrim után erre áll vissza) |
| `SCRIM_CRON_SECRET` | egy hosszú véletlen szöveg (pl. jelszógenerátorból) |

Ezek a titkok csak a Supabase-ben vannak, a weboldal kódjában és a böngészőben nem jelennek meg.

Ha a versenyjelszót a DatHoston átírod, a `SERVER_PASSWORD` titkot is írd át, különben a scrim utáni visszaállítás a régi jelszót tenné vissza.

### 5. Kapcsolat tesztelése
Az oldalon: Admin → Scrimek → **Kapcsolat tesztelése**. Ha zöld, és látszanak a konzol sorai, a szerver vezérelhető.

### 6. Időzítő (percenként)
1. Supabase → Integrations → **Cron** bekapcsolása (ez a `pg_cron`).
2. SQL Editorban a `supabase/frissites_9_scrim_idozito.sql` lefuttatása. Előtte a `SAJAT_TITOK` helyére írd be ugyanazt, amit a `SCRIM_CRON_SECRET` titokba írtál.

Ha percenként fut, de nincs mit csinálnia, nem nyúl a szerverhez.

### 7. Indítás
Admin → Scrimek:
- foglalható napok, órák, sávhossz és heti keret beállítása;
- a meccsnapok lezárása;
- végül **„A foglalás nyitva van”** → Mentés.

## Ki foglalhat?
Alapból a csapat bármelyik nevezett tagja foglalhat. Ezt a tippoldal már meglévő nevezési listája (`team_members` tábla) alapján dönti el, a Discord-felhasználónév szerint.

Ha egy csapathoz az admin oldalon kapitányt veszel fel, onnantól annál a csapatnál csak a kapitány foglalhat.

## Ha valami elakad
- **Admin → Scrimek → Foglalások:** a hibák a foglalás mellett látszanak, a gombokkal kézzel is be lehet tölteni vagy le lehet zárni egy scrimet.
- **Az időzítő hívásai:** SQL Editorban:
  ```sql
  select * from net._http_response order by created desc limit 10;
  ```
- **Az időzítő kikapcsolása:**
  ```sql
  select cron.unschedule('scrim-idozito');
  ```
- **Meccsnap előtt:** zárd le a napot. Ha mégis futna valami, nyomd meg a „Futó scrim lezárása” gombot, majd töltsd be a versenymeccset a szokásos módon.
