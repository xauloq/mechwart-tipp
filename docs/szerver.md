# Bajnoki meccsek automatikusan a szerveren

Mit csinál:
- A bajnoki CS2-meccs a kezdés előtt 10 perccel (állítható) magától betöltődik a szerverre. A meccsfájl az adatbázis névsorából készül, nem kell JSON-t írni.
- Ha éppen scrim fut, lezárja, és visszaállítja a versenyjelszót.
- A meccs alatt élő állás látszik a tippoldalon és a Bajnokság oldalon.
- A meccs végén beírja az eredményt (a tippek ettől kiértékelődnek, a tabella és az ágrajz frissül).
- Utána letölti a MatchZy statisztikát a szerverről. Ha a CSV nem érhető el, az eseménynapló adataiból tölti fel.

## Beállítás (egyszer)

1. **SQL:** Supabase → SQL Editor → `supabase/frissites_12_szerver.sql` → Run.
2. **Edge Function:** Supabase → Edge Functions → `scrim` → a kódot cseréld le a `supabase/functions/scrim/index.ts` új tartalmára → Deploy. A Verify JWT maradjon kikapcsolva. Új titok nem kell, a meglévőket használja (DatHost, `SERVER_PASSWORD`, `SCRIM_CRON_SECRET`).
3. **Próba egy tesztmeccsel**, mielőtt bekapcsolod:
   - Admin → új meccs, például `cs-teszt-999`, CS2, Bo1, két olyan csapattal, amelynek van névsora (például Jóllakott Óvodások és CCNA Certified Fraggers). A kezdés legyen 10–15 perc múlva, hogy ne nagyon tippeljen rá senki.
   - Szervezés → Szerver és bajnokság → a meccsnél **Betöltés most**.
   - Lépj fel a szerverre. A panelen meg kell jelennie az eseményeknek (series_start, going_live, round_end).
   - Ha látszanak az események, a konzolban `css_endmatch`, és a tesztmeccset töröld az adminban.
4. **Bekapcsolás:** Szervezés → Szerver és bajnokság → **Automatikus betöltés**.

## Használat

- A meccs-ID végén szám legyen: `cs-r4-401`, `cs-po-501`. Ebből lesz a MatchZy meccs-ID, és erről ismeri fel a statisztikát.
- A playoff-meccsek kör-neve legyen `1. elődöntő`, `2. elődöntő`, `Döntő`, `3. helyért`, formátum Bo3 / Bo5. Így kerülnek a helyükre az ágrajzon, és a szerver is Bo3/Bo5 vétóval tölti be őket.
- **Cserejátékos:** a panelen a meccs, a csapat, a SteamID64 és a név megadásával. A névsorba kerül, és ha a meccs már be van töltve, a szerveren is azonnal hozzáadja. Csak mechwartos diák lehet.
- Ha bekapcsolt automatika mellett egy meccset mégis kézzel töltesz be RCON-nal, előtte kapcsold ki az automatikát. Ha nem teszed, a kezdés előtti 10 percben újratöltené. Egy már futó, kézzel betöltött meccshez nem nyúl: a kezdés után 5 perccel már nem tölt be magától.
- Ha valami félremegy: **Leállítás** (css_endmatch), utána **Újratöltés**. Az eredményt kézzel is beírhatod az adminban. Amit kézzel beírtál, azt az automatika nem írja felül.
- A JSON-fájlok a gépeden tartaléknak megmaradhatnak.
