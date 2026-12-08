# Belépők – beállítás és használat

Webes belépő QR-kóddal, ami Androidon és iPhone-on is működik, alkalmazás nélkül. Androidon emellett Google Walletbe is menthető.

- **Belépő oldala:** `/belepo/?k=<kód>`. Ezen a linken megy ki mindenkinek a saját belépője. Itt elmentheti képként, a Google Walletbe, vagy kimásolhatja a linket.
- **Nézők:** `/belepo/` oldal, Discord-belépés után a „Nézői belépő igénylése” gombbal. Egy fiók rendezvényenként egy belépőt kaphat.
- **Szervezők:** `/admin/belepok/` oldal. Itt hozhatók létre a játékos- és szervezői belépők, itt van a lista, itt lehet beléptetni kamerával, és itt állítható a nézői igénylés be- és kikapcsolása, illetve a létszámkorlát.
- **Gyors beléptetés:** ha egy szervező a telefonja sima kamerájával beolvassa a QR-kódot, megnyílik a belépő. Ha a szervező be van jelentkezve, ott megjelenik a „Beléptetés” gomb.

Egy belépővel csak egyszer lehet bemenni. Másodszorra az oldal „Már belépett” jelzést ad, a belépés idejével.

## 1. Adatbázis (egyszer kell lefuttatni)

Supabase → SQL Editor → New query → a `supabase/frissites_7_belepok.sql` teljes tartalma → Run.

Ez a következőket hozza létre:
- az `events` táblát egy „teszt” rendezvénnyel, amelyen a nézői igénylés be van kapcsolva;
- a `tickets` táblát;
- a beléptetés és az igénylés függvényeit.

A fájl többször is lefuttatható, a meglévő adatokat nem bántja.

## 2. Google Wallet (nem kötelező; enélkül a gomb nem látszik)

1. Nyisd meg a **Google Pay & Wallet Console**-t: <https://pay.google.com/business/console>. Ott: Google Wallet API → kiállítói fiók létrehozása. Jegyezd fel az **Issuer ID**-t (számsor).
2. **Google Cloud Console** (<https://console.cloud.google.com>):
   - hozz létre egy projektet;
   - kapcsold be a **Google Wallet API**-t;
   - a „Service accounts” menüben hozz létre egy szolgáltatásfiókot;
   - a fióknál: Keys → Add key → JSON. Letöltődik egy JSON fájl.
3. A Wallet Console-ban a **Users** menüben hívd meg a szolgáltatásfiók e-mail-címét **Developer** jogosultsággal.
4. **Supabase:**
   - Edge Functions → Deploy a new function → Via Editor.
   - A neve legyen `google-wallet`.
   - Tartalma: a `supabase/functions/google-wallet/index.ts` fájl.
   - A függvény beállításainál a **Verify JWT** (Enforce JWT verification) legyen **kikapcsolva**.
5. Supabase → Edge Functions → **Secrets**:
   - `GW_ISSUER_ID`: az Issuer ID;
   - `GW_SA_JSON`: a letöltött JSON fájl teljes tartalma.
6. **Vercel** → Settings → Environment Variables: `NEXT_PUBLIC_GOOGLE_WALLET` = `1`. Utána újra kell telepíteni (redeploy).

Amíg a Google jóvá nem hagyja a kiállítói fiókot („publishing access”), a fiók **demó módban** van. Ilyenkor csak azok a Google-fiókok tudnak menteni, amelyeket a Wallet Console-ban hozzáadtál tesztelőnek. A jóváhagyást a Console-ban kell kérni, és pár nap is lehet.

## 3. Apple Wallet

Az iPhone-on „saját kártyaként” létrehozott pass csak azon az egy telefonon működik, másnak nem küldhető ki. Kiküldhető Apple Wallet passhoz Apple fejlesztői fiók kell (évi 99 USD). A webes belépő iPhone-on enélkül is működik: a belépő menthető képként, vagy a link hozzáadható a kezdőképernyőhöz.
