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

### 2. DatHost API-hozzáférés
Az API e-mail-címmel és jelszóval azonosít. Ha Google-lel lépsz be a DatHostra, két lehetőség van:

**A) Külön API-fiók (ajánlott).** A fő fiókod Google-belépése érintetlen marad, és ha kell, a hozzáférés egy kattintással visszavonható.
1. Privát ablakban regisztrálj egy új DatHost-fiókot e-maillel és jelszóval. Ehhez nem kell új e-mail-cím: Gmailnél a `+` jeles alias is jó, például `sajatnev+mechwartapi@gmail.com`, ugyanabba a postafiókba érkezik.
2. A fő DatHost-fiókodban a fiókbeállításoknál hívd meg ezt az új fiókot, és fogadd el a meghívót.
3. A titkoknál: `DATHOST_EMAIL` és `DATHOST_PASSWORD` az új fiók adatai, a `DATHOST_ACCOUNT_EMAIL` pedig a fő fiókod e-mail-címe.

**B) Jelszó a mostani fiókhoz.** A DatHost belépőoldalán az „Elfelejtett jelszó” linkkel a Gmail-címedre kérhetsz jelszót. Ez a teljes fiókhoz ad hozzáférést, ezért erős, máshol nem használt jelszó legyen. Itt a `DATHOST_ACCOUNT_EMAIL` titok nem kell.

**Próba:** nyisd meg a <https://dathost.net/api/0.1/game-servers> címet, és a felugró ablakba írd be a választott fiók e-mailjét és jelszavát. Ha JSON jelenik meg (az A) változatnál ez lehet egy üres lista `[]`), a belépési adatok jók.

### 3. Az Edge Function telepítése
1. Supabase → Edge Functions → Deploy a new function → Via Editor. Név: `scrim`.
2. Tartalma: a `supabase/functions/scrim/index.ts` fájl.
3. A függvény beállításainál a **Verify JWT** (Enforce JWT verification) legyen **kikapcsolva**. A függvény maga ellenőrzi a hívókat.

### 4. Titkok
Supabase → Edge Functions → Secrets:

| Név | Érték |
|---|---|
| `DATHOST_EMAIL` | az API-hoz használt DatHost-fiók e-mail-címe |
| `DATHOST_PASSWORD` | ennek a fióknak a jelszava |
| `DATHOST_ACCOUNT_EMAIL` | csak az A) változatnál: a fő DatHost-fiók e-mail-címe |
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
