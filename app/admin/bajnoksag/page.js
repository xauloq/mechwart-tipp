'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, DEMO, signIn, isAdmin } from '../../../lib/supabase';
import { Avatar } from '../../../components/Board';
import { Login, Logout, Trash } from '../../../components/icons';
import ServerPanel from '../../../components/ServerPanel';

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}
// egyszerű CSV-olvasó (a MatchZy CSV-jében nincs idézőjeles mező, de a biztonság kedvéért kezeljük)
function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  const head = split(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [head[i], v.trim()])));
}

export default function BajnoksagAdmin() {
  const [user, setUser] = useState(null);
  const [ok, setOk] = useState(null);
  const [checked, setChecked] = useState(false);
  const [matches, setMatches] = useState([]);
  const [members, setMembers] = useState([]);
  const [caps, setCaps] = useState([]);
  const [statIds, setStatIds] = useState(new Set());
  const [cap, setCap] = useState({ game: 'cs2', team: '', discord: '' });
  const [up, setUp] = useState({ match: '', rows: null, name: '' });
  const [st, setSt] = useState({ ok: true, txt: '' });
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (DEMO) {
      const h = (x) => new Date(Date.now() + x * 3600000).toISOString();
      setMatches([
        { id: 'cs-r3-301', game: 'cs2', format: 'Bo1', team1: 'drift', team2: 'Tel-Aviv ESL', winner: null, kickoff: h(-0.6) },
        { id: 'cs-r3-303', game: 'cs2', format: 'Bo1', team1: 'NSG', team2: 'Perui pánsíposok', winner: null, kickoff: h(2.5) },
        { id: 'cs-r3-305', game: 'cs2', format: 'Bo1', team1: 'CCNA Certified Fraggers', team2: 'MC Isti Fan Club', winner: null, kickoff: h(50) },
        { id: 'cs-r3-306', game: 'cs2', format: 'Bo1', team1: 'Musor drop', team2: 'ÜssFuss!', winner: 1, score1: 13, score2: 3, kickoff: h(-23) },
      ]);
      return;
    }
    const [m, t, c, s] = await Promise.all([
      supabase.from('matches').select('id,game,round,format,team1,team2,kickoff,winner,score1,score2').order('kickoff', { ascending: false }),
      supabase.from('team_members').select('game,team,discord'),
      supabase.from('captains').select('game,team,discord'),
      supabase.from('match_stats').select('match_id'),
    ]);
    setMatches(m.data || []); setMembers(t.data || []); setCaps(c.data || []);
    setStatIds(new Set((s.data || []).map((x) => x.match_id)));
    if (c.error) setSt({ ok: false, txt: 'A captains tábla nem érhető el – futtasd le a frissites_10_egyeztetes.sql-t.' });
  }, []);

  useEffect(() => {
    if (DEMO) { setUser({ name: 'Demó' }); setOk(true); setChecked(true); reload(); return; }
    const apply = async (session) => {
      const u = userFrom(session); setUser(u);
      const a = u ? await isAdmin() : false; setOk(a); setChecked(true);
      if (a) await reload();
    };
    supabase.auth.getSession().then(({ data: d }) => apply(d.session));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') apply(s); });
    return () => sub.subscription.unsubscribe();
  }, [reload]);

  const act = async (fn, txt) => {
    setBusy(true);
    try { const r = await fn(); if (r?.error) throw r.error; setSt({ ok: true, txt: typeof txt === 'function' ? txt(r) : txt }); await reload(); return true; }
    catch (e) { setSt({ ok: false, txt: e.message || 'Hiba történt.' }); return false; }
    finally { setBusy(false); }
  };

  const teams = useMemo(() => {
    const g = {};
    for (const m of matches) for (const t of [m.team1, m.team2]) (g[m.game] ||= new Set()).add(t);
    return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b, 'hu'))]));
  }, [matches]);
  const capOf = (game, team) => caps.filter((c) => c.game === game && c.team === team);
  const memOf = (game, team) => members.filter((c) => c.game === game && c.team === team);
  const played = matches.filter((m) => m.game === 'cs2' && (m.winner === 1 || m.winner === 2));

  const onFile = async (f) => {
    if (!f) return;
    const rows = parseCsv(await f.text());
    const id = rows[0]?.matchid ? String(rows[0].matchid) : '';
    const guess = matches.find((m) => m.id.endsWith(`-${id}`));
    setUp({ match: guess?.id || up.match, rows, name: f.name });
  };

  return (
    <>
      <header className="top">
        <div className="row">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Bajnokság – admin</b></div>
          <div className="sp" />
          <Link href="/admin/" className="btn ghost sm">← Admin</Link>
          {user && !DEMO && (
            <div className="user">
              <Avatar name={user.name} url={user.avatar} />
              <button type="button" className="btn ghost" onClick={() => supabase.auth.signOut()} aria-label="Kilépés"><Logout size={18} /></button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap adm sc">
        {!checked && <div className="gate in"><p>Jogosultság ellenőrzése…</p></div>}
        {checked && !user && <div className="gate in"><h1>Bajnokság</h1><p>Lépj be a Discord-fiókoddal.</p><button type="button" className="btn big" onClick={() => signIn('/admin/bajnoksag/')}><Login size={20} /> Belépés Discorddal</button></div>}
        {checked && user && !ok && <div className="gate in"><h1>Nincs jogosultságod</h1><p>Ezt az oldalt csak a szervezők használhatják.</p></div>}

        {checked && ok && (
          <>
            <div className="adm-head">
              <div><span className="kick">SZERVEZŐI FELÜLET</span><h1>Szerver, kapitányok, statisztika</h1></div>
              <div className="sp" />
              <Link href="/egyeztetes/" className="btn ghost sm">Egyeztetés</Link>
              <Link href="/bajnoksag/" className="btn ghost sm">Bajnokság oldal</Link>
            </div>
            {st.txt && <div className={`vt-st ${st.ok ? 'ok' : 'bad'}`} style={{ marginBottom: 16 }} role="status">{st.txt}</div>}

            <ServerPanel matches={matches} onChanged={reload} />

            <div className="sc-2">
              <section className="adm-panel">
                <h2>Statisztika feltöltése</h2>
                <p className="sc-mini">Ha a szerver-automatika be van kapcsolva, ez magától megtörténik. Kézzel: a MatchZy CSV-je (match_data_map0_&lt;id&gt;.csv). A meccset a fájl alapján magától kiválasztja; ha egy meccshez már van statisztika, lecseréli.</p>
                <div className="sc-fields">
                  <label className="sc-f"><span>CSV-fájl</span><input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} /></label>
                  <label className="sc-f"><span>Meccs</span>
                    <select value={up.match} onChange={(e) => setUp({ ...up, match: e.target.value })}>
                      <option value="">– válassz –</option>
                      {matches.filter((m) => m.game === 'cs2').map((m) => <option key={m.id} value={m.id}>{m.id} · {m.team1} – {m.team2}{statIds.has(m.id) ? ' ✓' : ''}</option>)}
                    </select>
                  </label>
                </div>
                {up.rows && <p className="sc-mini">{up.name}: {up.rows.filter((r) => (r.team || '').toLowerCase() !== 'spectator').length} játékos sora.</p>}
                <div className="sc-fa"><button type="button" className="btn sm" disabled={busy || !up.rows || !up.match}
                  onClick={() => act(async () => { const { data, error } = await supabase.rpc('stats_upload', { p_match: up.match, p_rows: up.rows }); if (error) throw error; return data; }, (n) => `Feltöltve: ${n} játékos sora.`).then((x) => x && setUp({ match: '', rows: null, name: '' }))}>Feltöltés</button></div>
                <div className="sc-lbl" style={{ marginTop: 16 }}>Lejátszott CS2-meccsek</div>
                <div className="sc-list">
                  {played.map((m) => <div key={m.id}><span>{m.id} · {m.team1} {m.score1}–{m.score2} {m.team2}</span><b style={{ color: statIds.has(m.id) ? '#58d995' : '#ff8a8d', fontSize: 13 }}>{statIds.has(m.id) ? 'van statisztika' : 'hiányzik'}</b></div>)}
                </div>
              </section>

              <section className="adm-panel">
                <h2>Csapatkapitányok</h2>
                <p className="sc-mini">Az egyeztető chatben csak a kapitányok írhatnak a csapat nevében. Ha egy csapatnál nincs kapitány megadva, átmenetileg a csapat összes nevezett tagja kapitánynak számít. A Discord-felhasználónevet (a @-os nevet) kisbetűvel add meg.</p>
                <form className="sc-fields" onSubmit={(e) => { e.preventDefault(); if (cap.team && cap.discord) act(() => supabase.from('captains').insert({ game: cap.game, team: cap.team, discord: cap.discord.trim().toLowerCase().replace(/^@/, '') }), 'Kapitány felvéve').then((x) => x && setCap({ ...cap, discord: '' })); }}>
                  <label className="sc-f"><span>Játék</span><select value={cap.game} onChange={(e) => setCap({ ...cap, game: e.target.value, team: '' })}><option value="cs2">CS2</option><option value="lol">LoL</option></select></label>
                  <label className="sc-f"><span>Csapat</span><select value={cap.team} onChange={(e) => setCap({ ...cap, team: e.target.value })}><option value="">– válassz –</option>{(teams[cap.game] || []).map((t) => <option key={t}>{t}</option>)}</select></label>
                  <label className="sc-f"><span>Discord-név</span><input value={cap.discord} onChange={(e) => setCap({ ...cap, discord: e.target.value })} placeholder="pl. texaskolbasz" /></label>
                  <div className="sc-fa"><button type="submit" className="btn sm" disabled={busy || !cap.team || !cap.discord}>Felvétel</button></div>
                </form>
                {['cs2', 'lol'].map((g) => (
                  <div key={g}>
                    <div className="sc-lbl" style={{ marginTop: 16 }}>{g === 'cs2' ? 'CS2' : 'LoL'}</div>
                    <div className="sc-list">
                      {(teams[g] || []).map((t) => {
                        const c = capOf(g, t);
                        return (
                          <div key={t}>
                            <span><b style={{ color: 'var(--ink)' }}>{t}</b> · {c.length ? c.map((x) => x.discord).join(', ') : <i style={{ color: '#ffd978' }}>nincs kapitány – most a tagok írhatnak ({memOf(g, t).length} fő)</i>}</span>
                            {c.map((x) => <button key={x.discord} type="button" className="btn ghost sm ic" title={`${x.discord} törlése`} disabled={busy}
                              onClick={() => act(() => supabase.from('captains').delete().match({ game: g, team: t, discord: x.discord }), 'Kapitány törölve')}><Trash size={16} /></button>)}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
}
