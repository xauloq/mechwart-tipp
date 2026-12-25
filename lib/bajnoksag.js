// Bajnokság oldal: svájci ágrajz, tabella, LoL-csoportok, játékosstatisztikák
import { supabase } from './supabase';

export async function loadAll() {
  const [m, s] = await Promise.all([
    supabase.from('matches').select('*').order('kickoff', { ascending: true }),
    supabase.from('match_stats').select('*'),
  ]);
  if (m.error) throw m.error;
  return { matches: m.data || [], stats: s.error ? [] : s.data || [] };
}

export const roundOf = (m) => {
  const a = /-r(\d+)-/.exec(m.id || ''); if (a) return +a[1];
  const b = /(\d+)\.\s*kör/i.exec(m.round || ''); return b ? +b[1] : 0;
};
const done = (m) => m.winner === 1 || m.winner === 2;
const winnerOf = (m) => (m.winner === 1 ? m.team1 : m.team2);
const loserOf = (m) => (m.winner === 1 ? m.team2 : m.team1);

// ---------- CS2 svájci rendszer ----------
// Kizárt csapatok: a lejátszott eredményeik megmaradnak (az ellenfelek Buchholzában is),
// de a tabellán a végére kerülnek, és nem juthatnak tovább.
export const KIZART = ['knb miracles'];
// Erőnyerő körönként (páratlan csapatszámnál): győzelemnek számít, ellenfél nélkül.
// Csak akkor él, ha az adott kör már ki van sorsolva (van meccse).
export const ERONYERO = { 4: 'Perui pánsíposok' };
export const isDQ = (t) => KIZART.includes(t);

export function swiss(all) {
  const ms = all.filter((m) => m.game === 'cs2' && (/svájci/i.test(m.round || '') || /^cs-r\d+-/.test(m.id || '')));
  const teams = new Map();
  const T = (n) => { if (!teams.has(n)) teams.set(n, { team: n, w: 0, l: 0, rw: 0, rl: 0, opp: [], form: [] }); return teams.get(n); };
  ms.forEach((m) => { T(m.team1); T(m.team2); });
  const rounds = [...new Set(ms.map(roundOf))].filter(Boolean).sort((a, b) => a - b);
  const out = [];
  for (const r of rounds) {
    const list = ms.filter((m) => roundOf(m) === r);
    // a kör előtti mérleg szerint csoportosítva
    const pools = new Map();
    for (const m of list) {
      const a = T(m.team1), b = T(m.team2);
      const recKey = `${a.w}–${a.l}`;
      if (!pools.has(recKey)) pools.set(recKey, { rec: recKey, w: a.w, l: a.l, matches: [] });
      pools.get(recKey).matches.push(m);
    }
    for (const m of list) {
      const a = T(m.team1), b = T(m.team2);
      a.opp.push(m.team2); b.opp.push(m.team1);
      if (!done(m)) { a.form.push({ r, res: null, m }); b.form.push({ r, res: null, m }); continue; }
      const w = T(winnerOf(m)), l = T(loserOf(m));
      w.w++; l.l++;
      const s1 = m.score1 ?? 0, s2 = m.score2 ?? 0;
      a.rw += s1; a.rl += s2; b.rw += s2; b.rl += s1;
      w.form.push({ r, res: 'W', m }); l.form.push({ r, res: 'L', m });
    }
    const bye = ERONYERO[r];
    if (bye && list.length) { const t = T(bye); t.w++; t.form.push({ r, res: 'W', m: null, bye: true }); }
    out.push({ n: r, pools: [...pools.values()].sort((x, y) => y.w - x.w || x.l - y.l) });
  }
  // Buchholz: a lejátszott meccsek ellenfeleinek győzelmei
  const table = [...teams.values()].map((t) => ({ ...t, rd: t.rw - t.rl,
    dq: isDQ(t.team),
    bh: t.form.filter((f) => f.res && f.m).reduce((s, f) => s + (teams.get(f.m.team1 === t.team ? f.m.team2 : f.m.team1)?.w || 0), 0) }));
  table.sort((x, y) => (x.dq - y.dq) || y.w - x.w || x.l - y.l || y.bh - x.bh || y.rd - x.rd || x.team.localeCompare(y.team, 'hu'));
  return { rounds: out, table };
}

// ---------- LoL csoportok ----------
export function lolGroups(all) {
  const ms = all.filter((m) => m.game === 'lol');
  const groups = new Map();
  for (const m of ms) {
    const g = /^([A-Z]) csoport/i.exec(m.round || '')?.[1]?.toUpperCase();
    if (!g) continue;
    if (!groups.has(g)) groups.set(g, { name: `${g} csoport`, teams: new Map(), matches: [] });
    const G = groups.get(g); G.matches.push(m);
    for (const t of [m.team1, m.team2]) if (!G.teams.has(t)) G.teams.set(t, { team: t, w: 0, l: 0, kd: 0, p: 0 });
    if (done(m)) {
      const a = G.teams.get(m.team1), b = G.teams.get(m.team2);
      a.p++; b.p++;
      const d = (m.score1 ?? 0) - (m.score2 ?? 0);
      a.kd += d; b.kd -= d;
      if (m.winner === 1) { a.w++; b.l++; } else { b.w++; a.l++; }
    }
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name)).map((G) => ({
    ...G, table: [...G.teams.values()].sort((x, y) => y.w - x.w || x.l - y.l || y.kd - x.kd),
    matches: G.matches.sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff)),
  }));
}

// ---------- játékosstatisztikák ----------
// HLTV Rating 1.0 (nyilvános képlet: kill, túlélés, multikill)
export function rating(p, rounds) {
  if (!rounds) return 0;
  const k1 = Math.max(0, p.kills - 2 * p.k2 - 3 * p.k3 - 4 * p.k4 - 5 * p.k5);
  const kr = p.kills / rounds / 0.679, sr = (rounds - p.deaths) / rounds / 0.317;
  const mr = (k1 + 4 * p.k2 + 9 * p.k3 + 16 * p.k4 + 25 * p.k5) / rounds / 1.277;
  return (kr + 0.7 * sr + mr) / 2.7;
}

// a CSV-ben a csapatnév eltérhet a meccsétől (pl. „Spray and Pray” ↔ „Spray & Pray (S&P)”): a hasonlóbbhoz rendeljük
const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9áéíóöőúüű]/g, '');
const pre = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
function canonTeams(m, rows) {
  const names = [...new Set(rows.map((r) => r.team))];
  if (!m) return Object.fromEntries(names.map((n) => [n, n]));
  const out = {};
  const sc = names.map((n) => ({ n, a: pre(norm(n), norm(m.team1)), b: pre(norm(n), norm(m.team2)) }));
  sc.forEach((x) => { out[x.n] = x.a >= x.b ? m.team1 : m.team2; });
  if (names.length === 2 && out[names[0]] === out[names[1]]) {
    const [x, y] = sc; const first = x.a - x.b >= y.a - y.b ? x : y;
    out[first.n] = m.team1; out[(first === x ? y : x).n] = m.team2;
  }
  return out;
}

// körök száma egy meccsen: az eredményből, ha nincs, a nyitópárbajok számából
export function roundsOf(m, rows) {
  // Bo1-nél az eredmény a körök száma; Bo3/Bo5-nél az eredmény pályákban van, ott a nyitópárbajokból számol
  if (m && (!m.format || m.format === 'Bo1') && m.score1 != null && m.score2 != null && m.score1 + m.score2 > 0) return m.score1 + m.score2;
  const byTeam = {}; rows.forEach((r) => { byTeam[r.team] = (byTeam[r.team] || 0) + r.entry_count; });
  return Math.max(0, ...Object.values(byTeam));
}

export function boards(matches, stats) {
  const byMatch = new Map();
  stats.forEach((s) => { if (!byMatch.has(s.match_id)) byMatch.set(s.match_id, []); byMatch.get(s.match_id).push(s); });
  const mIdx = new Map(matches.map((m) => [m.id, m]));
  const per = new Map();      // match_id → { rounds, rows: [...with rating, adr] }
  const players = new Map();  // steamid → aggregate
  for (const [id, rows] of byMatch) {
    const m = mIdx.get(id); const R = roundsOf(m, rows);
    const canon = canonTeams(m, rows);
    const out = rows.map((r) => ({ ...r, team: canon[r.team] || r.team, side: m && canon[r.team] === m.team2 ? 2 : 1, rating: rating(r, R), adr: R ? r.damage / R : 0, hsp: r.kills ? (100 * r.hs) / r.kills : 0 }));
    per.set(id, { rounds: R, rows: out });
    for (const r of out) {
      if (!players.has(r.steamid)) players.set(r.steamid, { steamid: r.steamid, name: r.name, team: r.team, maps: 0, rounds: 0, kills: 0, deaths: 0, assists: 0, damage: 0, hs: 0, k2: 0, k3: 0, k4: 0, k5: 0, entry_count: 0, entry_wins: 0, util_dmg: 0, flashed: 0, v1_count: 0, v1_wins: 0, v2_count: 0, v2_wins: 0, rsum: 0 });
      const p = players.get(r.steamid);
      p.name = r.name; p.team = r.team; p.maps++; p.rounds += R; p.rsum += r.rating * R;
      for (const k of ['kills', 'deaths', 'assists', 'damage', 'hs', 'k2', 'k3', 'k4', 'k5', 'entry_count', 'entry_wins', 'util_dmg', 'flashed', 'v1_count', 'v1_wins', 'v2_count', 'v2_wins']) p[k] += r[k] || 0;
    }
  }
  // a kizárt csapat játékosai nem kerülnek a toplistákra (a meccsenkénti statisztikában megmaradnak)
  const list = [...players.values()].filter((p) => !isDQ(p.team)).map((p) => ({
    ...p, rating: p.rounds ? p.rsum / p.rounds : 0, adr: p.rounds ? p.damage / p.rounds : 0, kd: p.deaths ? p.kills / p.deaths : p.kills,
    hsp: p.kills ? (100 * p.hs) / p.kills : 0, clutch: p.v1_wins + p.v2_wins, multi: p.k3 + p.k4 + p.k5,
  }));
  return { per, players: list };
}

// ---------- ágrajz: svájci szakasz csoportokkal és nyilakkal ----------
export const SWISS_ROUNDS = 4;
const recKey = (r) => `${r.w}-${r.l}`;
export const recLabel = (k) => k.split('/').map((x) => x.replace('-', '–')).join(' / ');

export function swissBracket(all, total = SWISS_ROUNDS) {
  const ms = all.filter((m) => m.game === 'cs2' && (/svájci/i.test(m.round || '') || /^cs-r\d+-/.test(m.id || '')));
  const rec = new Map();
  const R = (t) => { if (!rec.has(t)) rec.set(t, { w: 0, l: 0 }); return rec.get(t); };
  ms.forEach((m) => { R(m.team1); R(m.team2); });
  const pos = new Map();   // `${kör}|${csapat}` → csoport kulcsa
  const res = new Map();   // `${kör}|${csapat}` → 'W' | 'L'
  const cols = [];
  let lastDone = 0;
  for (let r = 1; r <= total; r++) {
    const list = ms.filter((m) => roundOf(m) === r).sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
    if (!list.length) {
      // még nem sorsolt kör: a lehetséges mérlegek; ha az előző kör kész, a csapatok is
      const known = lastDone === r - 1;
      const pools = [];
      for (let w = r - 1; w >= 0; w--) {
        const key = `${w}-${r - 1 - w}`;
        const teams = known ? [...rec.entries()].filter(([t, x]) => recKey(x) === key && !isDQ(t)).map(([t]) => t).sort((a, b) => a.localeCompare(b, 'hu')) : [];
        if (known && !teams.length) continue;
        pools.push({ key, w, l: r - 1 - w, recs: [key], ghost: true, teams, matches: [] });
      }
      cols.push({ n: r, ghost: true, pools });
      continue;
    }
    const pools = new Map();
    for (const m of list) {
      const ka = recKey(R(m.team1)), kb = recKey(R(m.team2));
      const ks = [ka, kb].sort((x, y) => +y.split('-')[0] - +x.split('-')[0]);
      const key = ka === kb ? ka : ks.join('/');
      if (!pools.has(key)) {
        const [w, l] = ks[0].split('-').map(Number);
        const [w2, l2] = ks[1].split('-').map(Number);
        pools.set(key, { key, w, l, mixed: ka !== kb, order: ka === kb ? w - l : (w - l + w2 - l2) / 2, recs: [...new Set(ks)], matches: [] });
      }
      pools.get(key).matches.push(m);
      pos.set(`${r}|${m.team1}`, key); pos.set(`${r}|${m.team2}`, key);
    }
    const bye = ERONYERO[r];
    if (bye) {
      const x = R(bye), k = recKey(x);
      pools.set('bye', { key: 'bye', w: x.w, l: x.l, bye: true, order: -99, recs: [k], teams: [bye], matches: [] });
      pos.set(`${r}|${bye}`, 'bye');
    }
    for (const m of list) {
      if (!done(m)) continue;
      R(winnerOf(m)).w++; R(loserOf(m)).l++;
      res.set(`${r}|${winnerOf(m)}`, 'W'); res.set(`${r}|${loserOf(m)}`, 'L');
    }
    if (bye) { R(bye).w++; res.set(`${r}|${bye}`, 'W'); }
    const complete = list.every(done);
    if (complete && lastDone === r - 1) lastDone = r;
    cols.push({ n: r, pools: [...pools.values()].sort((a, b) => (b.order ?? b.w - b.l) - (a.order ?? a.w - a.l)), complete });
  }

  // nyilak a csoportok között
  const edges = [];
  const seen = new Set();
  const add = (from, to, kind) => { const k = `${from}>${to}>${kind}`; if (!seen.has(k)) { seen.add(k); edges.push({ from, to, kind }); } };
  const next = (k, kind) => { const [w, l] = k.split('-').map(Number); return kind === 'w' ? `${w + 1}-${l}` : `${w}-${l + 1}`; };
  for (let r = 1; r < total; r++) {
    const a = cols[r - 1], b = cols[r];
    if (!a.ghost && !b.ghost) {
      for (const t of rec.keys()) {
        const p1 = pos.get(`${r}|${t}`), p2 = pos.get(`${r + 1}|${t}`), rs = res.get(`${r}|${t}`);
        if (p1 && p2 && rs) add(`s${r}:${p1}`, `s${r + 1}:${p2}`, rs === 'W' ? 'w' : 'l');
      }
    } else {
      const keys = new Set(b.pools.map((p) => p.key));
      for (const p of a.pools) for (const k of p.recs) for (const kind of ['w', 'l']) {
        const to = next(k, kind);
        if (keys.has(to)) add(`s${r}:${p.key}`, `s${r + 1}:${to}`, `${kind} g`);
      }
    }
  }
  // az utolsó kör után: playoff (1–4.) vagy kiesés
  const lastCol = cols[total - 1];
  const finished = lastDone === total;
  return { cols, edges, finished, lastCol, pos, total };
}

// a tabella első 4 helye és a többiek; az utolsó kör nyilai a végeredményhez
export function swissExits(br, table) {
  const ok = table.filter((t) => !t.dq);
  const top = ok.slice(0, 4).map((t) => t.team), rest = ok.slice(4).map((t) => t.team);
  const edges = [];
  const seen = new Set();
  const add = (from, to, kind) => { const k = `${from}>${to}>${kind}`; if (!seen.has(k)) { seen.add(k); edges.push({ from, to, kind }); } };
  const r = br.total, col = br.lastCol;
  if (br.finished) {
    for (const t of [...top, ...rest]) { const p = br.pos.get(`${r}|${t}`); if (p) add(`s${r}:${p}`, top.includes(t) ? 'po' : 'ki', top.includes(t) ? 'w' : 'l'); }
  } else {
    for (const p of col.pools) {
      const best = Math.max(...p.recs.map((k) => +k.split('-')[0])), worst = Math.max(...p.recs.map((k) => +k.split('-')[1]));
      if (best >= Math.ceil((r - 1) / 2)) add(`s${r}:${p.key}`, 'po', 'w g');
      if (worst >= 1 || best < r - 1) add(`s${r}:${p.key}`, 'ki', 'l g');
    }
  }
  return { top, rest, edges };
}

// ---------- playoff (elődöntők, döntő, 3. hely) ----------
export function playoffOf(all, game, seeds) {
  const ms = all.filter((m) => m.game === game);
  const sfs = ms.filter((m) => /elődöntő/i.test(m.round || '')).sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff) || a.id.localeCompare(b.id));
  const fin = ms.find((m) => /döntő/i.test(m.round || '') && !/elődöntő|negyeddöntő/i.test(m.round || '')) || null;
  const bronze = ms.find((m) => /3\.\s*hely|bronz/i.test(m.round || '')) || null;
  // az első elődöntő az, amelyikben az 1. kiemelt játszik
  let sf = [sfs[0] || null, sfs[1] || null];
  if (sf[0] && sf[1] && seeds[0] && [sf[1].team1, sf[1].team2].includes(seeds[0])) sf = [sf[1], sf[0]];
  return { sf, fin, bronze, champion: fin && done(fin) ? winnerOf(fin) : null };
}
