'use client';
// Szervezői panel: a bajnoki CS2-meccsek automatikus betöltése, élő állapot, cserejátékos, eseménynapló
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, DEMO } from '../lib/supabase';
import { server } from '../lib/scrim';
import { mapName } from '../lib/elo';

const TZ = 'Europe/Budapest';
const when = (d) => new Date(d).toLocaleString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
const hhmm = (d) => (d ? new Date(d).toLocaleTimeString('hu-HU', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const ST = { betoltve: ['Betöltve, csatlakozás', 'sp-b'], elo: ['Élő', 'sp-l'], vege: ['Vége', 'sp-v'], hiba: ['Hiba / leállítva', 'sp-h'] };

const demo = () => {
  const now = Date.now();
  return {
    cfg: { enabled: true, auto_result: true, auto_stats: true, prep_min: 10 },
    live: [
      { match_id: 'cs-r3-301', status: 'elo', map: 'de_mirage', map_number: 0, score1: 9, score2: 7, round: 17, loaded_at: new Date(now - 40 * 60000).toISOString() },
      { match_id: 'cs-r3-306', status: 'vege', map: 'de_ancient', score1: 13, score2: 3, result_at: new Date(now - 86400000).toISOString(), stats_at: new Date(now - 86300000).toISOString() },
    ],
    events: [
      { id: 3, match_id: 'cs-r3-301', event: 'round_end', at: new Date(now - 60000).toISOString() },
      { id: 2, match_id: 'cs-r3-301', event: 'going_live', at: new Date(now - 30 * 60000).toISOString() },
      { id: 1, match_id: 'cs-r3-301', event: 'series_start', at: new Date(now - 38 * 60000).toISOString() },
    ],
  };
};

export default function ServerPanel({ matches, onChanged }) {
  const [cfg, setCfg] = useState(null);
  const [live, setLive] = useState([]);
  const [events, setEvents] = useState([]);
  const [msg, setMsg] = useState({ ok: true, txt: '' });
  const [busy, setBusy] = useState('');
  const [sub, setSub] = useState({ id: '', side: 1, steamid: '', name: '' });
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    if (DEMO) { const d = demo(); setCfg(d.cfg); setLive(d.live); setEvents(d.events); return; }
    const [c, l, e] = await Promise.all([
      supabase.from('cs_auto').select('*').eq('id', 1).maybeSingle(),
      supabase.from('cs_live').select('*'),
      supabase.from('cs_events').select('id,match_id,event,at').order('id', { ascending: false }).limit(15),
    ]);
    if (c.error) { setMissing(true); return; }
    setCfg(c.data); setLive(l.data || []); setEvents(e.data || []);
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const liveOf = useMemo(() => new Map(live.map((x) => [x.match_id, x])), [live]);
  const now = Date.now();
  const list = useMemo(() => matches
    .filter((m) => m.game === 'cs2' && ((m.winner == null && new Date(m.kickoff).getTime() > now - 6 * 3600000) || (liveOf.has(m.id) && new Date(m.kickoff).getTime() > now - 3 * 86400000)))
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff))
    .slice(0, 14), [matches, liveOf, now]);
  const open = matches.filter((m) => m.game === 'cs2' && m.winner == null);

  const saveCfg = async (patch) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    if (DEMO) return setMsg({ ok: true, txt: 'Demó: a beállítás nem mentődik.' });
    const { error } = await supabase.from('cs_auto').update({ enabled: next.enabled, auto_result: next.auto_result, auto_stats: next.auto_stats, prep_min: next.prep_min, updated_at: new Date().toISOString() }).eq('id', 1);
    setMsg(error ? { ok: false, txt: error.message } : { ok: true, txt: 'Beállítás mentve.' });
  };

  const run = async (key, op, extra, okTxt) => {
    if (DEMO) return setMsg({ ok: true, txt: 'Demó: a szerverhez nem nyúl.' });
    setBusy(key);
    const r = await server(op, extra);
    setBusy('');
    setMsg(r.ok ? { ok: true, txt: typeof okTxt === 'function' ? okTxt(r) : okTxt } : { ok: false, txt: r.error || 'Hiba történt.' });
    await load(); onChanged?.();
    return r.ok;
  };

  if (missing) return (
    <section className="adm-panel srvp">
      <h2>Szerver-automatika</h2>
      <p className="sc-mini">A táblák még nincsenek létrehozva: futtasd le a <b>frissites_12_szerver.sql</b>-t, és telepítsd újra a „scrim” Edge Functiont (docs/szerver.md).</p>
    </section>
  );
  if (!cfg) return null;
  const subMatch = matches.find((m) => m.id === sub.id);

  return (
    <section className="adm-panel srvp">
      <div className="sp-head">
        <div>
          <h2>Szerver-automatika</h2>
          <p className="sc-mini">A bajnoki CS2-meccs a kezdés előtt {cfg.prep_min} perccel magától betöltődik a szerverre. A meccs végén az eredmény és a statisztika magától bekerül. Ha egy meccset kézzel töltesz be RCON-nal, kapcsold ki az automatikát.</p>
        </div>
        <span className={`sp-pill ${cfg.enabled ? 'on' : ''}`}>{cfg.enabled ? 'Bekapcsolva' : 'Kikapcsolva'}</span>
      </div>

      <div className="sp-cfg">
        <label className="sc-sw"><input type="checkbox" checked={cfg.enabled} onChange={(e) => saveCfg({ enabled: e.target.checked })} /> Automatikus betöltés</label>
        <label className="sc-sw"><input type="checkbox" checked={cfg.auto_result} onChange={(e) => saveCfg({ auto_result: e.target.checked })} /> Eredmény beírása a meccs végén</label>
        <label className="sc-sw"><input type="checkbox" checked={cfg.auto_stats} onChange={(e) => saveCfg({ auto_stats: e.target.checked })} /> Statisztika letöltése</label>
        <label className="sc-f sp-num"><span>Betöltés a kezdés előtt (perc)</span>
          <input type="number" min={3} max={60} value={cfg.prep_min} onChange={(e) => setCfg({ ...cfg, prep_min: e.target.value })} onBlur={(e) => saveCfg({ prep_min: Math.min(60, Math.max(3, +e.target.value || 10)) })} />
        </label>
      </div>

      {msg.txt && <div className={`vt-st ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.txt}</div>}

      <div className="sc-lbl">Következő és friss meccsek</div>
      <div className="sp-list">
        {list.length === 0 && <div className="sp-empty">Nincs kiírt CS2-meccs a következő napokra.</div>}
        {list.map((m) => {
          const l = liveOf.get(m.id);
          const [label, cls] = l ? ST[l.status] : m.winner != null ? ['Eredmény kézzel', 'sp-v'] : ['Vár', 'sp-w'];
          const k = (x) => `${x}-${m.id}`;
          return (
            <div key={m.id} className="sp-row">
              <div className="sp-m">
                <b>{m.team1} – {m.team2}</b>
                <small>{m.id} · {m.format} · {when(m.kickoff)}</small>
              </div>
              <div className="sp-s">
                <span className={`sp-tag ${cls}`}>{label}</span>
                {l && l.status === 'elo' && <small>{l.score1}:{l.score2}{l.map ? ` · ${mapName(l.map)}` : ''}{m.format !== 'Bo1' ? ` · pályák ${l.series1}–${l.series2}` : ''}</small>}
                {l && l.status === 'vege' && <small>{l.result_at ? 'eredmény beírva' : m.winner != null ? 'eredmény már volt' : 'eredmény nem lett beírva'} · {l.stats_at ? 'statisztika kész' : 'statisztika vár'}</small>}
                {l?.last_error && l.status !== 'vege' && <small className="sp-err">{l.last_error}</small>}
              </div>
              <div className="sp-a">
                {m.winner == null && <button type="button" className="btn sm" disabled={!!busy} onClick={() => run(k('l'), 'tload', { id: m.id }, 'Betöltve. A játékosok csatlakozhatnak.')}>{busy === k('l') ? '…' : l ? 'Újratöltés' : 'Betöltés most'}</button>}
                {l && ['betoltve', 'elo'].includes(l.status) && <button type="button" className="btn ghost sm" disabled={!!busy} onClick={() => { if (window.confirm(`Biztosan leállítod: ${m.team1} – ${m.team2}? A szerveren a meccs véget ér.`)) run(k('s'), 'tstop', { id: m.id }, 'Leállítva.'); }}>Leállítás</button>}
                {l && l.status === 'vege' && !l.stats_at && <button type="button" className="btn ghost sm" disabled={!!busy} onClick={() => run(k('t'), 'tstats', { id: m.id }, (r) => `Statisztika: ${r.rows} játékos (${r.source}).`)}>Statisztika most</button>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sp-2">
        <form className="sp-sub" onSubmit={(e) => { e.preventDefault(); run('sub', 'addplayer', { id: sub.id, side: sub.side, steamid: sub.steamid.trim(), name: sub.name.trim() }, (r) => `${sub.name}: ${r.note}.`).then((ok) => ok && setSub({ ...sub, steamid: '', name: '' })); }}>
          <div className="sc-lbl">Cserejátékos</div>
          <p className="sc-mini">A csapat névsorába kerül. Ha a meccs már be van töltve, a szerveren is azonnal hozzáadja.</p>
          <div className="sc-fields">
            <label className="sc-f"><span>Meccs</span>
              <select value={sub.id} onChange={(e) => setSub({ ...sub, id: e.target.value })}>
                <option value="">– válassz –</option>
                {open.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.team1} – {m.team2}</option>)}
              </select>
            </label>
            <label className="sc-f"><span>Csapat</span>
              <select value={sub.side} onChange={(e) => setSub({ ...sub, side: +e.target.value })} disabled={!subMatch}>
                <option value={1}>{subMatch?.team1 || '1. csapat'}</option>
                <option value={2}>{subMatch?.team2 || '2. csapat'}</option>
              </select>
            </label>
            <label className="sc-f"><span>SteamID64</span><input value={sub.steamid} onChange={(e) => setSub({ ...sub, steamid: e.target.value })} placeholder="7656119…" inputMode="numeric" /></label>
            <label className="sc-f"><span>Név</span><input value={sub.name} onChange={(e) => setSub({ ...sub, name: e.target.value })} placeholder="pl. Mateskio" maxLength={32} /></label>
          </div>
          <div className="sc-fa"><button type="submit" className="btn sm" disabled={!!busy || !sub.id || !/^7656\d{13}$/.test(sub.steamid.trim()) || !sub.name.trim()}>Hozzáadás</button></div>
        </form>

        <div>
          <div className="sc-lbl">Eseménynapló a szerverről</div>
          <div className="sp-ev">
            {events.length === 0 && <div className="sp-empty">Még nem jött esemény. Az első automatikusan betöltött meccsnél jelenik meg.</div>}
            {events.map((e) => <div key={e.id}><time>{hhmm(e.at)}</time><b>{e.event}</b><span>{e.match_id}</span></div>)}
          </div>
        </div>
      </div>
    </section>
  );
}
