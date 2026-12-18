// Mechwart – a versenyszerver vezérlése: scrimek és bajnoki CS2-meccsek
// Supabase Edge Function, neve: scrim   (Verify JWT: KIKAPCSOLVA – a hívásokat maga ellenőrzi)
//
//  GET  ?action=match&id=<foglalás>&k=<kulcs>    scrim meccsfájl a MatchZy-nek (matchzy_loadmatch_url)
//  GET  ?action=tmatch&id=<meccs-ID>&k=<kulcs>   bajnoki meccsfájl a MatchZy-nek
//  POST ?action=event  fejléc: X-Mechwart-Key     a MatchZy eseménynaplója (matchzy_remote_log_url)
//  POST ?action=tick   fejléc: x-cron-secret      percenként hívja az időzítő
//  POST ?action=admin  fejléc: Authorization: Bearer <szervező bejelentkezése>
//        { "op": "test" }                 kapcsolat ellenőrzése (szerver állapota + a konzol utolsó sorai)
//        { "op": "load", "id": "<uuid>" } egy scrim betöltése azonnal
//        { "op": "end" }                  a futó scrim lezárása, versenyjelszó vissza
//        { "op": "tload",  "id": "cs-r4-401" }   bajnoki meccs betöltése azonnal
//        { "op": "tstop",  "id": "cs-r4-401" }   bajnoki meccs leállítása (css_endmatch)
//        { "op": "tstats", "id": "cs-r4-401" }   statisztika letöltése most
//        { "op": "addplayer", "id": "cs-r4-401", "side": 1|2, "steamid": "7656…", "name": "…" }  cserejátékos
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
const PREP_MIN = 10; // ennyivel a kezdés előtt tölti be a scrimet, hogy legyen idő csatlakozni
const NMAPS: Record<string, number> = { Bo1: 1, Bo3: 3, Bo5: 5 };
const enc = encodeURIComponent;
const errText = (e: unknown) => String((e as Error)?.message || e).slice(0, 300);

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-mechwart-key',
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
    await cmd('matchzy_remote_log_url ""'); // a scrim eseményei ne menjenek a bajnoki naplóba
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

  // 0) bajnoki meccsek (elsőbbségük van a scrimekkel szemben)
  try { await tTick(log); } catch (e) { log.push(`bajnoki hiba: ${errText(e)}`); }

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
    const busyT = await tBusy(null);
    if (blocked.length) { await patch(b.id, { status: 'lemondva', last_error: 'A nap közben le lett zárva.' }); log.push(`lezárt nap #${b.no}`); }
    else if (busyT) log.push(`vár #${b.no}: bajnoki meccs van a szerveren (${busyT.match_id})`);
    else if (running.length) log.push(`vár #${b.no}: még fut egy másik scrim`);
    else { const r = await start(b); log.push(`indítás #${b.no}: ${r.ok ? 'ok' : r.error}`); }
  }
  return log;
}

// =====================================================================
//  BAJNOKI CS2-MECCSEK
// =====================================================================
const one = async (path: string) => (await db(path))?.[0] ?? null;
const getMatch = (id: string) => one(`matches?id=eq.${enc(id)}&select=*`);
const getLive = (id: string) => one(`cs_live?match_id=eq.${enc(id)}&select=*`);
const setLive = (id: string, body: Record<string, unknown>) =>
  db('cs_live', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ match_id: id, ...body, updated_at: new Date().toISOString() }) });
const nMaps = (m: any) => NMAPS[m?.format] || 1;

// a MatchZy meccs-ID a mi ID-nk végén álló szám (cs-r3-301 → 301); a scrimek 90000 felett vannak
export function mzIdOf(id: string) { const x = /(\d+)$/.exec(id || ''); const n = x ? Number(x[1]) : 0; return n >= 1 && n < 90000 ? n : null; }

async function tSecret(m: any) {
  const s = await one(`cs_secrets?match_id=eq.${enc(m.id)}&select=*`);
  if (s) return s;
  const mz = mzIdOf(m.id);
  if (!mz) throw new Error(`A meccs-ID végén 1 és 89999 közötti szám kell (pl. cs-r4-401): ${m.id}`);
  const [n] = await db('cs_secrets', { method: 'POST', body: JSON.stringify({ match_id: m.id, mz_id: mz }) });
  return n;
}

export function vetoFor(n: number) {
  if (n === 5) return ['team1_ban', 'team2_ban', 'team1_pick', 'team2_pick', 'team1_pick', 'team2_pick'];
  if (n === 3) return ['team1_ban', 'team2_ban', 'team1_pick', 'team2_pick', 'team1_ban', 'team2_ban'];
  return ['team1_ban', 'team2_ban', 'team1_ban', 'team2_ban', 'team1_ban', 'team2_ban'];
}

async function tMatchJson(m: any, sec: any) {
  const [rows, set] = await Promise.all([
    db(`scrim_rosters?team=in.(${[m.team1, m.team2].map((t: string) => `"${t.replace(/"/g, '')}"`).join(',')})&select=team,steamid,name`),
    db('scrim_settings?id=eq.1&select=spectators'),
  ]);
  const team = (name: string) => ({ name, players: Object.fromEntries(rows.filter((r: any) => r.team === name).map((r: any) => [r.steamid, r.name])) });
  const t1 = team(m.team1), t2 = team(m.team2);
  for (const t of [t1, t2]) if (!Object.keys(t.players).length) throw new Error(`Nincs névsor ehhez a csapathoz: ${t.name}`);
  const inTeams = new Set([...Object.keys(t1.players), ...Object.keys(t2.players)]);
  const spect = Object.fromEntries(Object.entries(set?.[0]?.spectators || {}).filter(([id]) => !inTeams.has(id)));
  const n = nMaps(m);
  return {
    matchid: sec.mz_id,
    team1: t1, team2: t2,
    num_maps: n,
    maplist: POOL,
    skip_veto: false,
    veto_mode: vetoFor(n),
    side_type: 'standard',
    spectators: { players: spect },
    clinch_series: true,
    players_per_team: 5,
    min_players_to_ready: 5,
    min_spectators_to_ready: 0,
  };
}

// fut-e másik bajnoki meccs a szerveren (élő, vagy 3 órán belül betöltött és még el nem kezdett)
async function tBusy(exceptId: string | null) {
  const since = Date.now() - 3 * 3600000;
  const rows = await db('cs_live?status=in.(elo,betoltve)&select=match_id,status,loaded_at');
  return rows.find((r: any) => r.match_id !== exceptId && (r.status === 'elo' || new Date(r.loaded_at || 0).getTime() >= since)) || null;
}

async function tLoad(m: any) {
  try {
    const sec = await tSecret(m);
    await tMatchJson(m, sec); // előre ellenőrzi a névsort, hogy ne félig töltsön be
    const run = await db('scrim_bookings?status=eq.fut&select=*');
    if (run.length) { await finish(run[0]); for (const b of run.slice(1)) await patch(b.id, { status: 'lezart', ended_at: new Date().toISOString() }); }
    else { await cmd('css_endmatch'); await wait(1500); }
    const pw = Deno.env.get('SERVER_PASSWORD');
    if (pw) await cmd(`sv_password ${q(pw)}`);
    await cmd(`matchzy_remote_log_url ${q(`${URL_}/functions/v1/scrim?action=event`)}`);
    await cmd('matchzy_remote_log_header_key "X-Mechwart-Key"');
    await cmd(`matchzy_remote_log_header_value ${q(sec.load_token)}`);
    await cmd(`matchzy_loadmatch_url ${q(`${URL_}/functions/v1/scrim?action=tmatch&id=${enc(m.id)}&k=${sec.load_token}`)}`);
    await setLive(m.id, { status: 'betoltve', loaded_at: new Date().toISOString(), live_at: null, finished_at: null, result_at: null, stats_at: null, stats_tries: 0,
      map: null, map_number: 0, round: 0, score1: 0, score2: 0, series1: 0, series2: 0, maps: [], last_error: null });
    return { ok: true };
  } catch (e) {
    await setLive(m.id, { status: 'hiba', last_error: errText(e) }).catch(() => {});
    return { ok: false, error: errText(e) };
  }
}

async function tTick(log: string[]) {
  const cfg = await one('cs_auto?id=eq.1&select=*');
  if (!cfg) return;
  // statisztika a befejezett meccsekhez (a CSV a pálya vége után pár másodperccel készül el)
  if (cfg.auto_stats) {
    const before = new Date(Date.now() - 60000).toISOString();
    const pend = await db(`cs_live?status=eq.vege&stats_at=is.null&stats_tries=lt.30&finished_at=lte.${before}&select=*&limit=3`);
    for (const l of pend) { const r = await tStats(l.match_id); log.push(`statisztika ${l.match_id}: ${r.ok ? `${r.rows} sor (${r.source})` : r.error}`); }
  }
  if (!cfg.enabled) return;
  const now = Date.now();
  const soon = new Date(now + (cfg.prep_min || 10) * 60000).toISOString();
  // csak a kezdés utáni 5 percig tölt be magától: egy kézzel betöltött, már futó meccshez nem nyúl
  const from = new Date(now - 5 * 60000).toISOString();
  const due = await db(`matches?game=eq.cs2&winner=is.null&kickoff=lte.${soon}&kickoff=gte.${from}&order=kickoff&select=*`);
  for (const m of due) {
    if (await getLive(m.id)) continue; // már foglalkoztunk vele (betöltve, fut, vége vagy hiba)
    const busy = await tBusy(m.id);
    if (busy) { log.push(`vár ${m.id}: a szerveren még ${busy.match_id} van`); break; }
    const r = await tLoad(m);
    log.push(`betöltés ${m.id}: ${r.ok ? 'ok' : r.error}`);
    break; // percenként legfeljebb egy betöltés
  }
}

// ---------- eseménynapló ----------
const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
function upMap(maps: any[], n: number, patchMap: Record<string, unknown>) {
  const out = Array.isArray(maps) ? maps.map((x) => ({ ...x })) : [];
  let x = out.find((y) => y.n === n);
  if (!x) { x = { n }; out.push(x); out.sort((a, b) => a.n - b.n); }
  Object.assign(x, patchMap);
  return out;
}

async function tFinalize(m: any, live: any, ev: any) {
  const maps = (live.maps || []).filter((x: any) => x.s1 != null && x.s2 != null);
  let s1: number, s2: number;
  if (nMaps(m) === 1) {
    const mp = maps[0];
    s1 = mp ? num(mp.s1) : num(live.score1); s2 = mp ? num(mp.s2) : num(live.score2);
  } else {
    s1 = ev?.team1_series_score != null ? num(ev.team1_series_score) : maps.filter((x: any) => x.s1 > x.s2).length;
    s2 = ev?.team2_series_score != null ? num(ev.team2_series_score) : maps.filter((x: any) => x.s2 > x.s1).length;
  }
  let w = s1 > s2 ? 1 : s2 > s1 ? 2 : 0;
  if (!w) w = ev?.winner?.team === 'team1' ? 1 : ev?.winner?.team === 'team2' ? 2 : 0;
  const now = new Date().toISOString();
  const upd: Record<string, unknown> = { status: 'vege', finished_at: live.finished_at || now };
  if (nMaps(m) > 1) { upd.series1 = s1; upd.series2 = s2; }
  const cfg = await one('cs_auto?id=eq.1&select=auto_result');
  if (w && cfg?.auto_result !== false && m.winner == null) {
    await db(`matches?id=eq.${enc(m.id)}&winner=is.null`, { method: 'PATCH', body: JSON.stringify({ winner: w, score1: s1, score2: s2 }) });
    upd.result_at = now;
  }
  await setLive(m.id, upd);
}

// ha a döntő pályáról nem jött külön esemény: a 7 pályából ami nincs kitiltva és nincs még lejátszva
async function deciderMap(id: string, maps: any[]) {
  const evs = await db(`cs_events?match_id=eq.${enc(id)}&event=in.(map_vetoed,map_picked)&select=body`);
  const used = new Set([...evs.map((e: any) => e.body?.map_name), ...maps.map((x) => x.map)].filter(Boolean));
  const left = POOL.filter((x) => !used.has(x));
  return left.length === 1 ? left[0] : null;
}

async function onEvent(req: Request) {
  const raw = await req.text();
  if (raw.length > 512000) return json({ error: 'túl nagy' }, 413);
  let ev: any; try { ev = JSON.parse(raw); } catch { return json({ error: 'hibás JSON' }, 400); }
  const mz = num(ev?.matchid);
  if (!mz || mz >= 90000) return json({ ok: true, ignored: true }); // scrim vagy ismeretlen
  const sec = await one(`cs_secrets?mz_id=eq.${mz}&select=*`);
  if (!sec || sec.load_token !== (req.headers.get('x-mechwart-key') || '')) return json({ error: 'tiltott' }, 403);
  const id = sec.match_id;
  const type = String(ev.event || '').slice(0, 40);
  await db('cs_events', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ match_id: id, event: type, body: ev }) });
  if (Math.random() < 0.05) await db(`cs_events?at=lt.${new Date(Date.now() - 30 * 86400000).toISOString()}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } }).catch(() => {});

  const m = await getMatch(id);
  if (!m) return json({ ok: true });
  const live = (await getLive(id)) || { maps: [], status: 'betoltve' };
  const n = num(ev.map_number);
  const now = new Date().toISOString();
  switch (type) {
    case 'map_picked': case 'map_selected': case 'side_picked': {
      if (!ev.map_name) break;
      const maps = upMap(live.maps, n, { map: ev.map_name });
      await setLive(id, { maps, ...(n === num(live.map_number) ? { map: ev.map_name } : {}) });
      break;
    }
    case 'going_live': {
      let map = (live.maps || []).find((x: any) => x.n === n)?.map || ev.map_name || null;
      if (!map) map = await deciderMap(id, live.maps || []);
      const maps = map ? upMap(live.maps, n, { map }) : live.maps || [];
      await setLive(id, { status: 'elo', map_number: n, map, maps, round: 0, score1: 0, score2: 0, live_at: live.live_at || now });
      break;
    }
    case 'round_end': {
      await setLive(id, { status: 'elo', map_number: n, round: num(ev.round_number), score1: num(ev.team1?.score), score2: num(ev.team2?.score),
        ...(ev.team1?.series_score != null ? { series1: num(ev.team1.series_score), series2: num(ev.team2?.series_score) } : {}), live_at: live.live_at || now });
      break;
    }
    case 'map_result': {
      const maps = upMap(live.maps, n, { s1: num(ev.team1?.score), s2: num(ev.team2?.score) });
      const nl = { ...live, maps, score1: num(ev.team1?.score), score2: num(ev.team2?.score) };
      await setLive(id, { maps, score1: nl.score1, score2: nl.score2,
        series1: maps.filter((x: any) => x.s1 > x.s2).length, series2: maps.filter((x: any) => x.s2 > x.s1).length });
      if (nMaps(m) === 1) await tFinalize(m, nl, ev);
      break;
    }
    case 'series_end': case 'series_result': {
      await tFinalize(m, live, ev);
      break;
    }
  }
  return json({ ok: true });
}

// ---------- statisztika ----------
export function parseCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const split = (l: string) => { const out: string[] = []; let cur = '', qq = false; for (const ch of l) { if (ch === '"') qq = !qq; else if (ch === ',' && !qq) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  const head = split(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [head[i], v.trim()])));
}
const STAT_KEYS = ['kills', 'deaths', 'assists', 'damage', 'hs', 'k2', 'k3', 'k4', 'k5', 'entry_count', 'entry_wins', 'util_dmg', 'flashed', 'v1_count', 'v1_wins', 'v2_count', 'v2_wins', 'shots', 'hits'];
export function rowFromCsv(r: any) {
  return { steamid: r.steamid64, team: r.team, name: r.name, kills: num(r.kills), deaths: num(r.deaths), assists: num(r.assists), damage: num(r.damage), hs: num(r.head_shot_kills),
    k2: num(r.enemy2ks), k3: num(r.enemy3ks), k4: num(r.enemy4ks), k5: num(r.enemy5ks), entry_count: num(r.entry_count), entry_wins: num(r.entry_wins),
    util_dmg: num(r.utility_damage), flashed: num(r.enemies_flashed), v1_count: num(r.v1_count), v1_wins: num(r.v1_wins), v2_count: num(r.v2_count), v2_wins: num(r.v2_wins),
    shots: num(r.shots_fired_total), hits: num(r.shots_on_target_total) };
}
export function rowFromEvent(p: any, team: string) {
  const s = p?.stats || {};
  const fk = num(s.first_kills_t) + num(s.first_kills_ct), fd = num(s.first_deaths_t) + num(s.first_deaths_ct);
  return { steamid: String(p.steamid), team, name: p.name || String(p.steamid), kills: num(s.kills), deaths: num(s.deaths), assists: num(s.assists), damage: num(s.damage),
    hs: num(s.headshot_kills), k2: num(s['2k']), k3: num(s['3k']), k4: num(s['4k']), k5: num(s['5k']), entry_count: fk + fd, entry_wins: fk,
    util_dmg: num(s.utility_damage), flashed: num(s.enemies_flashed), v1_count: num(s['1v1']), v1_wins: num(s['1v1']), v2_count: num(s['1v2']), v2_wins: num(s['1v2']), shots: 0, hits: 0 };
}
// több pálya (Bo3/Bo5) sorainak összeadása játékosonként
export function sumRows(lists: any[][]) {
  const by = new Map<string, any>();
  for (const list of lists) for (const r of list) {
    if (!/^\d{17}$/.test(String(r.steamid)) || String(r.team || '').toLowerCase() === 'spectator') continue;
    const x = by.get(r.steamid);
    if (!x) { by.set(r.steamid, { ...r }); continue; }
    x.name = r.name; x.team = r.team;
    for (const k of STAT_KEYS) x[k] = num(x[k]) + num(r[k]);
  }
  return [...by.values()];
}

async function dhFile(path: string) {
  const parts = path.split('/').map(enc).join('/');
  for (const pre of ['', 'csgo/', 'game/csgo/']) {
    const r = await dh(`/files/${pre}${parts}`);
    if (r.ok) return await r.text();
    await r.body?.cancel();
  }
  return null;
}

async function tStats(id: string) {
  const live = await getLive(id);
  const m = await getMatch(id);
  const sec = await one(`cs_secrets?match_id=eq.${enc(id)}&select=*`);
  if (!live || !m || !sec) return { ok: false, error: 'Ehhez a meccshez nincs szerveradat.' };
  const played = Math.max(1, (live.maps || []).filter((x: any) => x.s1 != null).length, num(live.series1) + num(live.series2));
  let lists: any[][] = [], source = 'CSV';
  try {
    for (let k = 0; k < played; k++) {
      const t = await dhFile(`MatchZy_Stats/${sec.mz_id}/match_data_map${k}_${sec.mz_id}.csv`);
      if (!t) { lists = []; break; }
      lists.push(parseCsv(t).map(rowFromCsv));
    }
  } catch { lists = []; }
  // ha 10 próbálkozás után sincs CSV, az eseménynapló pályavégi adataiból
  if (!lists.length && num(live.stats_tries) >= 9) {
    const evs = await db(`cs_events?match_id=eq.${enc(id)}&event=eq.map_result&order=id.desc&select=body`);
    const last = new Map<number, any>();
    for (const e of evs) { const n = num(e.body?.map_number); if (!last.has(n)) last.set(n, e.body); }
    lists = [...last.values()].map((b) => [
      ...(b.team1?.players || []).map((p: any) => rowFromEvent(p, m.team1)),
      ...(b.team2?.players || []).map((p: any) => rowFromEvent(p, m.team2)),
    ]).filter((l) => l.length);
    source = 'eseménynapló';
  }
  const rows = sumRows(lists);
  if (!rows.length) {
    await setLive(id, { stats_tries: num(live.stats_tries) + 1, last_error: 'A statisztika még nem érhető el a szerveren.' });
    return { ok: false, error: 'még nem érhető el' };
  }
  await db(`match_stats?match_id=eq.${enc(id)}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  await db('match_stats', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(rows.map((r) => ({ match_id: id, ...r }))) });
  await setLive(id, { stats_at: new Date().toISOString(), last_error: null });
  return { ok: true, rows: rows.length, source };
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

    if (action === 'tmatch') {
      const id = u.searchParams.get('id') || '', k = u.searchParams.get('k') || '';
      if (!/^[a-z0-9-]{1,40}$/i.test(id) || !/^[0-9a-f]{32}$/.test(k)) return json({ error: 'hibás kérés' }, 400);
      const sec = await one(`cs_secrets?match_id=eq.${enc(id)}&load_token=eq.${k}&select=*`);
      if (!sec) return json({ error: 'nincs ilyen' }, 404);
      const m = await getMatch(id);
      if (!m || m.winner != null) return json({ error: 'nem aktív' }, 410);
      return json(await tMatchJson(m, sec));
    }

    if (action === 'event') {
      if (req.method !== 'POST') return json({ error: 'csak POST' }, 405);
      return await onEvent(req);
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
      if (['tload', 'tstop', 'tstats', 'addplayer'].includes(body.op)) {
        const m = await getMatch(String(body.id || ''));
        if (!m || m.game !== 'cs2') return json({ ok: false, error: 'Nincs ilyen CS2-meccs.' });
        if (body.op === 'tload') {
          if (m.winner != null) return json({ ok: false, error: 'Ennek a meccsnek már van eredménye.' });
          return json(await tLoad(m));
        }
        if (body.op === 'tstop') {
          await cmd('css_endmatch');
          await setLive(m.id, { status: 'hiba', last_error: 'Kézzel leállítva.' });
          return json({ ok: true });
        }
        if (body.op === 'tstats') {
          const l = await getLive(m.id);
          if (l) await setLive(m.id, { stats_tries: Math.max(num(l.stats_tries), 9) }); // kézi kérésnél az eseménynapló is jó
          return json(await tStats(m.id));
        }
        const sid = String(body.steamid || '').trim(), name = String(body.name || '').trim().slice(0, 32).replace(/"/g, '');
        const side = Number(body.side) === 2 ? 2 : 1;
        if (!/^7656\d{13}$/.test(sid) || !name) return json({ ok: false, error: 'SteamID64 (17 számjegy, 7656…) és név kell.' });
        const team = side === 1 ? m.team1 : m.team2;
        await db('scrim_rosters', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ team, steamid: sid, name }) });
        const l = await getLive(m.id);
        if (l && ['betoltve', 'elo'].includes(l.status)) { await cmd(`matchzy_addplayer ${sid} team${side} ${q(name)}`); return json({ ok: true, note: 'névsorba felvéve, és a betöltött meccshez is hozzáadva' }); }
        return json({ ok: true, note: 'névsorba felvéve, a betöltéskor már benne lesz' });
      }
      return json({ error: 'ismeretlen művelet' }, 400);
    }
    return json({ error: 'ismeretlen kérés' }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message) }, 500);
  }
});
