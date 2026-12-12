// Mechwart scrimek – a versenyszerver vezérlése a foglalások alapján
// Supabase Edge Function, neve: scrim   (Verify JWT: KIKAPCSOLVA – a hívásokat maga ellenőrzi)
//
//  GET  ?action=match&id=<foglalás>&k=<kulcs>   a MatchZy innen tölti le a meccsfájlt (matchzy_loadmatch_url)
//  POST ?action=tick   fejléc: x-cron-secret     percenként hívja az időzítő: indítás, lezárás, lejárt foglalások
//  POST ?action=admin  fejléc: Authorization: Bearer <szervező bejelentkezése>
//        { "op": "test" }                 kapcsolat ellenőrzése (szerver állapota + a konzol utolsó sorai)
//        { "op": "load", "id": "<uuid>" } egy foglalás betöltése azonnal
//        { "op": "end" }                  a futó scrim lezárása, versenyjelszó vissza
//
// Titkok (Supabase → Edge Functions → Secrets):
//   DATHOST_EMAIL, DATHOST_PASSWORD   egy DatHost-fiók belépési adatai (az API ezzel azonosít)
//   DATHOST_ACCOUNT_EMAIL             (nem kötelező) ha a fenti egy külön, meghívott fiók: a fő fiók e-mail-címe
//   DATHOST_SERVER_ID                 6adf6d55c17048353fb70fba
//   SERVER_PASSWORD                   a versenyszerver rendes jelszava (scrim után erre áll vissza)
//   SCRIM_CRON_SECRET                 tetszőleges hosszú véletlen szöveg; ugyanez kerül az időzítőbe
// A SUPABASE_URL, SUPABASE_ANON_KEY és SUPABASE_SERVICE_ROLE_KEY-t a Supabase magától adja.

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const POOL = ['de_ancient', 'de_anubis', 'de_cache', 'de_dust2', 'de_inferno', 'de_mirage', 'de_nuke'];
const PREP_MIN = 10; // ennyivel a kezdés előtt tölti be a meccset, hogy legyen idő csatlakozni

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } });

// ---------- adatbázis (service role, a szerver oldalon) ----------
async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', prefer: 'return=representation', ...(init.headers || {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`DB ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const patch = (id: string, body: Record<string, unknown>) => db(`scrim_bookings?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(body) });

// ---------- DatHost ----------
function dh(path: string, init: RequestInit = {}) {
  const auth = btoa(`${Deno.env.get('DATHOST_EMAIL')}:${Deno.env.get('DATHOST_PASSWORD')}`);
  return fetch(`https://dathost.net/api/0.1/game-servers/${Deno.env.get('DATHOST_SERVER_ID')}${path}`, {
    // ha egy külön, meghívott DatHost-fiókkal azonosítunk, ez mondja meg, melyik fiók szerverén dolgozzon
    ...init, headers: { authorization: `Basic ${auth}`, ...(Deno.env.get('DATHOST_ACCOUNT_EMAIL') ? { 'Account-Email': Deno.env.get('DATHOST_ACCOUNT_EMAIL')! } : {}), ...(init.headers || {}) },
  });
}
async function cmd(line: string) {
  const body = new FormData(); body.append('line', line);
  const r = await dh('/console', { method: 'POST', body });
  if (!r.ok) throw new Error(`DatHost ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (s: string) => `"${String(s).replace(/"/g, '')}"`;

// ---------- meccsfájl ----------
async function matchJson(b: any) {
  const [rows, set] = await Promise.all([
    db(`scrim_rosters?team=in.(${[b.team1, b.team2].map((t: string) => `"${t.replace(/"/g, '')}"`).join(',')})&select=team,steamid,name`),
    db('scrim_settings?id=eq.1&select=spectators,min_ready'),
  ]);
  const team = (name: string) => ({ name, players: Object.fromEntries(rows.filter((r: any) => r.team === name).map((r: any) => [r.steamid, r.name])) });
  const t1 = team(b.team1), t2 = team(b.team2);
  const inTeams = new Set([...Object.keys(t1.players), ...Object.keys(t2.players)]);
  const spect = Object.fromEntries(Object.entries(set?.[0]?.spectators || {}).filter(([id]) => !inTeams.has(id)));
  return {
    matchid: 90000 + Number(b.no),
    team1: t1, team2: t2,
    num_maps: 1,
    maplist: b.map ? [b.map] : POOL,
    skip_veto: !!b.map,
    veto_mode: ['team1_ban', 'team2_ban', 'team1_ban', 'team2_ban', 'team1_ban', 'team2_ban'],
    side_type: b.map ? 'always_knife' : 'standard',
    spectators: { players: spect },
    clinch_series: true,
    players_per_team: 5,
    min_players_to_ready: set?.[0]?.min_ready ?? 5,
    min_spectators_to_ready: 0,
  };
}

// ---------- indítás / lezárás ----------
async function start(b: any) {
  const [sec] = await db(`scrim_secrets?booking_id=eq.${b.id}&select=password,load_token`);
  const url = `${URL_}/functions/v1/scrim?action=match&id=${b.id}&k=${sec.load_token}`;
  try {
    await cmd('css_endmatch'); await wait(1500);
    await cmd(`sv_password ${q(sec.password)}`);
    await cmd(`matchzy_loadmatch_url ${q(url)}`);
    await patch(b.id, { status: 'fut', loaded_at: new Date().toISOString(), last_error: null });
    return { ok: true };
  } catch (e) {
    await patch(b.id, { last_error: String((e as Error).message).slice(0, 300) });
    return { ok: false, error: String((e as Error).message) };
  }
}
async function finish(b: any | null) {
  await cmd('css_endmatch'); await wait(1000);
  const pw = Deno.env.get('SERVER_PASSWORD');
  if (pw) await cmd(`sv_password ${q(pw)}`);
  if (b) await patch(b.id, { status: 'lezart', ended_at: new Date().toISOString() });
}

async function tick() {
  const now = new Date();
  const iso = now.toISOString();
  const log: string[] = [];

  // 1) lejárt, el nem fogadott foglalások
  const stale = await db(`scrim_bookings?status=eq.nyitott&starts_at=lte.${iso}&select=id`);
  for (const b of stale) { await patch(b.id, { status: 'lemondva', last_error: 'Nem fogadta el senki időben.' }); log.push(`lejárt ${b.id}`); }

  // 2) véget ért scrim lezárása
  const over = await db(`scrim_bookings?status=eq.fut&ends_at=lte.${iso}&select=*`);
  for (const b of over) { try { await finish(b); log.push(`lezárva #${b.no}`); } catch (e) { await patch(b.id, { last_error: String((e as Error).message).slice(0, 300) }); } }

  // 3) induló scrim betöltése (kezdés előtt PREP_MIN perccel)
  const soon = new Date(now.getTime() + PREP_MIN * 60000).toISOString();
  const due = await db(`scrim_bookings?status=eq.megerositett&loaded_at=is.null&starts_at=lte.${soon}&ends_at=gt.${iso}&order=starts_at&limit=1&select=*`);
  if (due.length) {
    const b = due[0];
    const running = await db(`scrim_bookings?status=eq.fut&select=id`);
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date(b.starts_at));
    const blocked = await db(`scrim_blocks?day=eq.${day}&select=day`);
    if (blocked.length) { await patch(b.id, { status: 'lemondva', last_error: 'A nap közben le lett zárva.' }); log.push(`lezárt nap #${b.no}`); }
    else if (running.length) log.push(`vár #${b.no}: még fut egy másik scrim`);
    else { const r = await start(b); log.push(`indítás #${b.no}: ${r.ok ? 'ok' : r.error}`); }
  }
  return log;
}

async function isAdmin(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const r = await fetch(`${URL_}/rest/v1/rpc/is_admin`, { method: 'POST', headers: { apikey: ANON, authorization: auth, 'content-type': 'application/json' }, body: '{}' });
  return r.ok && (await r.json()) === true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const u = new URL(req.url);
  const action = u.searchParams.get('action');
  try {
    if (action === 'match') {
      const id = u.searchParams.get('id') || '', k = u.searchParams.get('k') || '';
      if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{32}$/.test(k)) return json({ error: 'hibás kérés' }, 400);
      const sec = await db(`scrim_secrets?booking_id=eq.${id}&load_token=eq.${k}&select=booking_id`);
      if (!sec.length) return json({ error: 'nincs ilyen' }, 404);
      const [b] = await db(`scrim_bookings?id=eq.${id}&select=*`);
      if (!b || !['megerositett', 'fut'].includes(b.status)) return json({ error: 'nem aktív' }, 410);
      return json(await matchJson(b));
    }

    if (action === 'tick') {
      const s = Deno.env.get('SCRIM_CRON_SECRET');
      if (!s || req.headers.get('x-cron-secret') !== s) return json({ error: 'tiltott' }, 403);
      return json({ ok: true, log: await tick() });
    }

    if (action === 'admin') {
      if (!(await isAdmin(req))) return json({ error: 'Ehhez szervezői jog kell.' }, 403);
      const body = await req.json().catch(() => ({}));
      if (body.op === 'test') {
        const info = await dh('');
        if (!info.ok) return json({ ok: false, error: `DatHost ${info.status}: ${info.status === 401 ? 'hibás e-mail vagy jelszó' : (await info.text()).slice(0, 200)}` });
        const s = await info.json();
        await cmd('status'); await wait(1500);
        const c = await dh('/console?max_lines=25');
        const lines = c.ok ? (await c.json()).lines || [] : [];
        return json({ ok: true, name: s.name, on: s.on, players_online: s.players_online, ip: s.ip, lines });
      }
      if (body.op === 'load') {
        const [b] = await db(`scrim_bookings?id=eq.${String(body.id || '').replace(/[^0-9a-f-]/g, '')}&select=*`);
        if (!b || !['megerositett', 'fut'].includes(b.status)) return json({ ok: false, error: 'Ez a foglalás nem tölthető be.' });
        return json(await start(b));
      }
      if (body.op === 'end') {
        const run = await db('scrim_bookings?status=eq.fut&select=*');
        await finish(run[0] || null);
        for (const b of run.slice(1)) await patch(b.id, { status: 'lezart', ended_at: new Date().toISOString() });
        return json({ ok: true });
      }
      return json({ error: 'ismeretlen művelet' }, 400);
    }
    return json({ error: 'ismeretlen kérés' }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message) }, 500);
  }
});
