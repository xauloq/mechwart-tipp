'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { supabase, DEMO, signIn, isAdmin } from '../../../lib/supabase';
import { MAPS, STATUS, DAYS, hhmm, fmtMin, parseHHMM, loadAll, saveSettings, addBlock, removeBlock, captains, addCaptain, removeCaptain, rosters, server, cancel, localDay, dayLabel } from '../../../lib/scrim';
import { Avatar } from '../../../components/Board';
import { Login, Logout, Trash, Refresh } from '../../../components/icons';

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}

export default function ScrimAdmin() {
  const [user, setUser] = useState(null);
  const [ok, setOk] = useState(null);
  const [checked, setChecked] = useState(false);
  const [data, setData] = useState(null);
  const [set, setSet] = useState(null);
  const [caps, setCaps] = useState([]);
  const [ros, setRos] = useState([]);
  const [blk, setBlk] = useState({ day: '', reason: '' });
  const [cap, setCap] = useState({ team: '', discord: '' });
  const [srv, setSrv] = useState(null);
  const [st, setSt] = useState({ ok: true, txt: '' });
  const [busy, setBusy] = useState(false);
  const [work, setWork] = useState('');

  const reload = useCallback(async () => {
    if (DEMO) {
      const s = { enabled: false, days: [1, 2, 3, 4], start_min: 1020, end_min: 1320, slot_min: 120, max_per_week: 2, days_ahead: 14, min_ready: 5 };
      setData({ settings: s, blocks: [{ day: '2026-12-18', reason: 'CS2 3. kör' }], bookings: [], teams: ['drift', 'knb miracles', 'NSG'] }); setSet(s); return;
    }
    try {
      const [d, c, r] = await Promise.all([loadAll(), captains(), rosters()]);
      setData(d); setSet(d.settings); setCaps(c); setRos(r);
    } catch (e) { setSt({ ok: false, txt: e.message }); }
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

  const act = async (fn, txt, label = '') => {
    setBusy(true); setWork(label);
    try { const r = await fn(); if (r && r.ok === false) throw { message: r.error }; setSt({ ok: true, txt }); await reload(); return r; }
    catch (e) { setSt({ ok: false, txt: e.message || 'Hiba történt.' }); }
    finally { setBusy(false); setWork(''); }
  };
  const save = () => act(() => saveSettings({
    enabled: set.enabled, days: set.days, start_min: set.start_min, end_min: set.end_min, slot_min: set.slot_min,
    max_per_week: set.max_per_week, days_ahead: set.days_ahead, min_ready: set.min_ready,
  }), 'Beállítások mentve');
  const test = async () => { setBusy(true); setWork('test'); setSrv(null); const r = await server('test'); setSrv(r); setBusy(false); setWork(''); };

  const upcoming = (data?.bookings || []).filter((b) => b.status !== 'lemondva' || new Date(b.starts_at) > new Date());
  const teamsWithRoster = [...new Set(ros.map((r) => r.team))];

  return (
    <>
      <header className="top">
        <div className="row">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Scrim-beállítások</b></div>
          <div className="sp" />
          <Link href="/admin/" className="btn ghost sm">← Admin</Link>
          {user && !DEMO && (
            <div className="user">
              <Avatar name={user.name} url={user.avatar} />
              <span className="u-n">{user.name}</span>
              <button type="button" className="btn ghost" onClick={async () => { await supabase.auth.signOut(); }} aria-label="Kilépés"><Logout size={18} /></button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap adm sc">
        {!checked && <div className="gate in"><p>Jogosultság ellenőrzése…</p></div>}
        {checked && !user && <div className="gate in"><h1>Scrimek</h1><p>Lépj be a Discord-fiókoddal.</p><button type="button" className="btn big" onClick={() => signIn('/admin/scrim/')}><Login size={20} /> Belépés Discorddal</button></div>}
        {checked && user && !ok && <div className="gate in"><h1>Nincs jogosultságod</h1><p>Ezt az oldalt csak a szervezők használhatják.</p></div>}

        {checked && ok && set && (
          <>
            <div className="adm-head">
              <div><span className="kick">SZERVEZŐI FELÜLET</span><h1>Scrimek</h1></div>
              <div className="sp" />
              <Link href="/scrim/" className="btn ghost sm">Foglalóoldal megnyitása</Link>
            </div>
            {st.txt && <div className={`vt-st ${st.ok ? 'ok' : 'bad'}`} style={{ marginBottom: 16 }} role="status">{st.txt}</div>}

            <div className="sc-2">
              <section className="adm-panel">
                <h2>Foglalási szabályok</h2>
                <label className="sc-sw"><input type="checkbox" checked={set.enabled} onChange={(e) => setSet({ ...set, enabled: e.target.checked })} /> A foglalás nyitva van a csapatoknak</label>
                <div className="sc-lbl">Foglalható napok</div>
                <div className="chips">{DAYS.map((d, i) => (
                  <button type="button" key={d} className="chip" aria-pressed={set.days.includes(i + 1)}
                    onClick={() => setSet({ ...set, days: set.days.includes(i + 1) ? set.days.filter((x) => x !== i + 1) : [...set.days, i + 1].sort() })}>{d}</button>))}
                </div>
                <div className="sc-fields">
                  <label>Első kezdés<input type="time" step="1800" value={fmtMin(set.start_min)} onChange={(e) => setSet({ ...set, start_min: parseHHMM(e.target.value) })} /></label>
                  <label>Utolsó vége<input type="time" step="1800" value={fmtMin(set.end_min)} onChange={(e) => setSet({ ...set, end_min: parseHHMM(e.target.value) })} /></label>
                  <label>Egy alkalom<select value={set.slot_min} onChange={(e) => setSet({ ...set, slot_min: +e.target.value })}>{[60, 90, 120, 150, 180].map((m) => <option key={m} value={m}>{m} perc</option>)}</select></label>
                  <label>Heti keret / csapat<input type="number" min="0" max="20" value={set.max_per_week} onChange={(e) => setSet({ ...set, max_per_week: +e.target.value })} /></label>
                  <label>Előre foglalható (nap)<input type="number" min="1" max="60" value={set.days_ahead} onChange={(e) => setSet({ ...set, days_ahead: +e.target.value })} /></label>
                  <label>Indításhoz kell (fő / csapat)<input type="number" min="1" max="5" value={set.min_ready} onChange={(e) => setSet({ ...set, min_ready: +e.target.value })} /></label>
                </div>
                <div className="adm-bar" style={{ marginTop: 14 }}><button type="button" className="btn" onClick={save} disabled={busy}>Mentés</button>
                  <span className="sc-mini">Sávok: {(() => { const a = []; for (let m = set.start_min; m + set.slot_min <= set.end_min; m += set.slot_min) a.push(fmtMin(m)); return a.join(', ') || 'nincs'; })()}</span></div>
              </section>

              <section className="adm-panel">
                <h2>Lezárt napok</h2>
                <p className="sc-mini">Meccsnapokon, szünetekben nem lehet foglalni. Ha egy már lefoglalt napot zársz le, a foglalás a kezdéskor magától lemondódik.</p>
                <form className="sc-fields" onSubmit={(e) => { e.preventDefault(); if (blk.day) act(() => addBlock(blk.day, blk.reason), 'Nap lezárva').then(() => setBlk({ day: '', reason: '' })); }}>
                  <label>Nap<input type="date" value={blk.day} onChange={(e) => setBlk({ ...blk, day: e.target.value })} /></label>
                  <label>Ok<input value={blk.reason} maxLength={60} placeholder="pl. CS2 3. kör" onChange={(e) => setBlk({ ...blk, reason: e.target.value })} /></label>
                  <div className="sc-fa"><button type="submit" className="btn sm" disabled={busy || !blk.day}>Lezárás</button></div>
                </form>
                <div className="sc-list">{data.blocks.map((b) => (
                  <div key={b.day}><b>{b.day}</b> <span>{dayLabel(b.day).name}{b.reason ? ' · ' + b.reason : ''}</span>
                    <button type="button" className="btn ghost sm ic" aria-label={`${b.day} feloldása`} onClick={() => act(() => removeBlock(b.day), 'Feloldva')}><Trash size={16} /></button></div>))}
                  {!data.blocks.length && <span className="sc-mini">Nincs lezárt nap.</span>}
                </div>
              </section>
            </div>

            <section className="adm-panel">
              <div className="adm-bar"><h2 style={{ margin: 0 }}>Szerver</h2><div className="sp" />
                <button type="button" className="btn sm" onClick={test} disabled={busy}>{work === 'test' ? 'Kapcsolódás…' : 'Kapcsolat tesztelése'}</button>
                <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { if (window.confirm('Lezárod a szerveren futó meccset, és visszaállítod a versenyjelszót?')) act(() => server('end'), 'Lezárva, versenyjelszó visszaállítva', 'end'); }}>{work === 'end' ? 'Lezárás…' : 'Futó scrim lezárása'}</button>
              </div>
              {srv && (srv.ok ? <div className="sc-srv"><div className="vt-st ok">A DatHost-kapcsolat működik · {srv.name} · {srv.on ? 'fut' : 'leállítva'}{srv.players_online != null ? ` · ${srv.players_online} játékos fent` : ''}</div>{srv.lines?.length > 0 && <pre>{srv.lines.slice(-15).join('\n')}</pre>}</div>
                : <div className="vt-st bad">{srv.error}</div>)}
            </section>

            <section className="adm-panel">
              <div className="adm-bar"><h2 style={{ margin: 0 }}>Foglalások</h2><div className="sp" /><button type="button" className="btn ghost sm ic" aria-label="Frissítés" onClick={reload}><Refresh size={18} /></button></div>
              {!upcoming.length ? <div className="empty">Még nincs foglalás.</div> : (
                <div className="sc-tw"><table className="sc-t">
                  <thead><tr><th>#</th><th>Időpont</th><th>Csapatok</th><th>Pálya</th><th>Állapot</th><th /></tr></thead>
                  <tbody>{upcoming.map((b) => (
                    <tr key={b.id}>
                      <td>{b.no}</td>
                      <td>{dayLabel(localDay(new Date(b.starts_at))).name.slice(0, 3)} {new Date(b.starts_at).toLocaleDateString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' })} {hhmm(b.starts_at)}–{hhmm(b.ends_at)}</td>
                      <td><b>{b.team1}</b> vs <b>{b.team2 || '—'}</b>{b.note && <small>{b.note}</small>}</td>
                      <td>{b.map ? MAPS[b.map] : 'vetó'}</td>
                      <td><span className={`sc-st ${b.status}`}>{STATUS[b.status]}</span>{b.last_error && <small className="sc-err">{b.last_error}</small>}</td>
                      <td className="sc-ra">
                        {['megerositett', 'fut'].includes(b.status) && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { if (window.confirm('Most azonnal betöltöd ezt a scrimet a szerverre? Ami épp fut, leáll.')) act(() => server('load', { id: b.id }), 'Betöltve a szerverre', 'load' + b.id); }}>{work === 'load' + b.id ? 'Betöltés…' : 'Betöltés most'}</button>}
                        {['nyitott', 'megerositett'].includes(b.status) && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { if (window.confirm('Lemondod ezt a foglalást?')) act(() => cancel(b.id), 'Lemondva'); }}>Lemondás</button>}
                      </td>
                    </tr>))}
                  </tbody>
                </table></div>
              )}
            </section>

            <section className="adm-panel">
              <h2>Ki foglalhat?</h2>
              <p className="sc-mini">Alapból a csapat bármelyik nevezett tagja foglalhat (a nevezési lista Discord-nevei alapján). Ha egy csapathoz itt felveszel valakit, onnantól annál a csapatnál csak az itt felsoroltak foglalhatnak.</p>
              <form className="sc-fields" onSubmit={(e) => { e.preventDefault(); if (cap.team && cap.discord) act(() => addCaptain(cap.team, cap.discord), 'Felvéve').then(() => setCap({ ...cap, discord: '' })); }}>
                <label>Csapat<select value={cap.team} onChange={(e) => setCap({ ...cap, team: e.target.value })}><option value="">Válassz…</option>{teamsWithRoster.map((t) => <option key={t}>{t}</option>)}</select></label>
                <label>Discord-felhasználónév<input value={cap.discord} placeholder="pl. summertime" onChange={(e) => setCap({ ...cap, discord: e.target.value })} /></label>
                <div className="sc-fa"><button type="submit" className="btn sm" disabled={busy || !cap.team || !cap.discord}>Felvétel</button></div>
              </form>
              <div className="sc-list">{caps.map((c) => (
                <div key={c.team + c.discord}><b>{c.team}</b> <span>{c.discord}</span>
                  <button type="button" className="btn ghost sm ic" aria-label="Törlés" onClick={() => act(() => removeCaptain(c.team, c.discord), 'Törölve')}><Trash size={16} /></button></div>))}
                {!caps.length && <span className="sc-mini">Nincs megadva kapitány, minden nevezett tag foglalhat.</span>}
              </div>
              <p className="sc-mini" style={{ marginTop: 12 }}>Névsor a meccsfájlhoz: {teamsWithRoster.length} csapat, {ros.length} játékos (a nevezési lista alapján).</p>
            </section>
          </>
        )}
      </main>
    </>
  );
}
