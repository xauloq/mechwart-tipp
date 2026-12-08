'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, DEMO, signIn, isAdmin } from '../../../lib/supabase';
import { KINDS, fmtNo, codeFrom, ticketUrl, loadEvents, adminTickets, adminCreate, adminPatch, adminRemove, saveEvent, checkIn } from '../../../lib/belepo';
import { Avatar } from '../../../components/Board';
import { Login, Logout, Check, Trash, Refresh } from '../../../components/icons';

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}
const RES = {
  ok: ['ok', 'MEHET BE'],
  mar_bent: ['warn', 'MÁR BELÉPETT'],
  visszavonva: ['bad', 'VISSZAVONT BELÉPŐ'],
  ismeretlen: ['bad', 'ISMERETLEN KÓD'],
  hiba: ['bad', 'HIBA'],
};
const hhmm = (iso) => iso ? new Date(iso).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }) : '';

// ---------- kamerás olvasó: Androidon a beépített BarcodeDetector, máshol (iPhone) jsQR ----------
function Scanner({ onCode }) {
  const video = useRef(null);
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState('');
  const stop = useRef(() => {});

  const start = async () => {
    setMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const v = video.current; v.srcObject = stream; v.setAttribute('playsinline', ''); await v.play();
      setOn(true);
      let det = null;
      if ('BarcodeDetector' in window) { try { det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch {} }
      const jsQR = det ? null : (await import('jsqr')).default;
      const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
      let alive = true, last = '', lastT = 0;
      const tick = async () => {
        if (!alive) return;
        if (v.readyState >= 2) {
          let text = null;
          try {
            if (det) { const r = await det.detect(v); text = r[0]?.rawValue || null; }
            else {
              const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
              cv.width = w; cv.height = h; ctx.drawImage(v, 0, 0, w, h);
              const r = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
              text = r?.data || null;
            }
          } catch {}
          const now = Date.now();
          if (text && (text !== last || now - lastT > 4000)) { last = text; lastT = now; onCode(text); }
        }
        setTimeout(tick, 180);
      };
      tick();
      stop.current = () => { alive = false; stream.getTracks().forEach((x) => x.stop()); setOn(false); };
    } catch (e) {
      setMsg(e?.name === 'NotAllowedError' ? 'A kamerához nem adtál engedélyt. A böngésző címsoránál engedélyezd, majd próbáld újra.' : 'A kamerát nem sikerült elindítani ezen az eszközön.');
    }
  };
  useEffect(() => () => stop.current(), []);
  return (
    <div className="sc">
      <div className={`sc-v ${on ? 'on' : ''}`}><video ref={video} muted playsInline /><span className="sc-frame" aria-hidden="true" /></div>
      {!on ? <button type="button" className="btn big" onClick={start}>Kamera indítása</button>
        : <button type="button" className="btn ghost" onClick={() => stop.current()}>Kamera leállítása</button>}
      {msg && <p className="bp-err">{msg}</p>}
    </div>
  );
}

export default function Belepok() {
  const [user, setUser] = useState(null);
  const [ok, setOk] = useState(null);
  const [checked, setChecked] = useState(false);
  const [events, setEvents] = useState([]);
  const [evId, setEvId] = useState('teszt');
  const [list, setList] = useState([]);
  const [res, setRes] = useState(null);
  const [manual, setManual] = useState('');
  const [kind, setKind] = useState('jatekos');
  const [names, setNames] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [st, setSt] = useState({ ok: true, txt: '' });
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async (id) => {
    if (DEMO) return;
    try { setList(await adminTickets(id)); } catch (e) { setSt({ ok: false, txt: e.message }); }
  }, []);

  useEffect(() => {
    if (DEMO) { setUser({ name: 'Demó' }); setOk(true); setChecked(true); return; }
    const apply = async (session) => {
      const u = userFrom(session); setUser(u);
      if (u) {
        const a = await isAdmin(); setOk(a);
        if (a) { try { const e = await loadEvents(); setEvents(e); const id = e[0]?.id || 'teszt'; setEvId(id); await reload(id); } catch (e) { setSt({ ok: false, txt: e.message }); } }
      } else setOk(false);
      setChecked(true);
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') apply(s); });
    return () => sub.subscription.unsubscribe();
  }, [reload]);

  const ev = events.find((e) => e.id === evId);
  const login = () => signIn('/admin/belepok/');
  const logout = async () => { await supabase.auth.signOut(); };

  // ---------- beléptetés ----------
  const handle = useCallback(async (text) => {
    const c = codeFrom(text);
    if (!c) { setRes({ allapot: 'ismeretlen' }); return; }
    try {
      const r = await checkIn(c); setRes({ ...r, at: Date.now() });
      if (navigator.vibrate) navigator.vibrate(r.allapot === 'ok' ? 80 : [60, 60, 60]);
      reload(evId);
    } catch (e) { setRes({ allapot: 'hiba', msg: e.message }); }
  }, [evId, reload]);

  // ---------- új belépők ----------
  const parsed = useMemo(() => names.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [n, t] = l.split(/[;\t]/).map((x) => (x || '').trim());
    return { name: n.slice(0, 80), team: t ? t.slice(0, 80) : null };
  }).filter((x) => x.name), [names]);
  const create = async () => {
    if (!parsed.length) return;
    setBusy(true);
    try {
      const rows = await adminCreate(parsed.map((p) => ({ ...p, kind, event_id: evId })));
      setNames(''); setSt({ ok: true, txt: `${rows.length} belépő elkészült` }); await reload(evId);
    } catch (e) { setSt({ ok: false, txt: e.message }); }
    setBusy(false);
  };

  // ---------- lista ----------
  const shown = list.filter((x) => (filter === 'all' || (filter === 'in' ? x.checked_in_at : x.kind === filter))
    && (!q || (x.name + ' ' + (x.team || '') + ' ' + fmtNo(x.no)).toLowerCase().includes(q.toLowerCase())));
  const cnt = (k) => list.filter((x) => x.kind === k && !x.revoked).length;
  const inside = list.filter((x) => x.checked_in_at && !x.revoked).length;

  const copy = async (x) => { try { await navigator.clipboard.writeText(ticketUrl(x.code)); setSt({ ok: true, txt: `${x.name} linkje kimásolva` }); } catch {} };
  const copyAll = async () => {
    const txt = shown.filter((x) => !x.revoked).map((x) => `${x.name}${x.team ? ' (' + x.team + ')' : ''}: ${ticketUrl(x.code)}`).join('\n');
    try { await navigator.clipboard.writeText(txt); setSt({ ok: true, txt: `${shown.length} link kimásolva` }); } catch {}
  };
  const patch = async (x, p, txt) => { try { await adminPatch(x.id, p); setSt({ ok: true, txt }); await reload(evId); } catch (e) { setSt({ ok: false, txt: e.message }); } };
  const remove = async (x) => {
    if (!window.confirm(`Biztosan törlöd ${x.name} belépőjét? A linkje ezután nem működik.`)) return;
    try { await adminRemove(x.id); setSt({ ok: true, txt: 'Törölve' }); await reload(evId); } catch (e) { setSt({ ok: false, txt: e.message }); }
  };
  const setEv = async (p) => { try { const e = await saveEvent(evId, p); setEvents((a) => a.map((x) => (x.id === e.id ? e : x))); setSt({ ok: true, txt: 'Mentve' }); } catch (e) { setSt({ ok: false, txt: e.message }); } };

  const R = res ? RES[res.allapot] || RES.hiba : null;

  return (
    <>
      <header className="top">
        <div className="row">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Belépők</b></div>
          <div className="sp" />
          <Link href="/admin/" className="btn ghost sm">← Admin</Link>
          {user && !DEMO && (
            <div className="user">
              <Avatar name={user.name} url={user.avatar} />
              <span className="u-n">{user.name}</span>
              <button type="button" className="btn ghost" onClick={logout} aria-label="Kilépés"><Logout size={18} /></button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap adm bk">
        {!checked && <div className="gate in"><p>Jogosultság ellenőrzése…</p></div>}
        {checked && !user && (
          <div className="gate in"><h1>Belépők</h1><p>Lépj be a Discord-fiókoddal.</p>
            <button type="button" className="btn big" onClick={login}><Login size={20} /> Belépés Discorddal</button></div>
        )}
        {checked && user && !ok && <div className="gate in"><h1>Nincs jogosultságod</h1><p>Ezt az oldalt csak a szervezők használhatják.</p></div>}

        {checked && ok && (
          <>
            <div className="adm-head">
              <div><span className="kick">BELÉPTETÉS · {ev ? ev.title.toUpperCase() : ''}</span><h1>Belépők</h1></div>
              <div className="sp" />
              <div className="bk-stats">
                <span><b>{inside}</b> bent</span><span><b>{cnt('jatekos')}</b> játékos</span><span><b>{cnt('szervezo')}</b> szervező</span><span><b>{cnt('nezo')}</b> néző</span>
              </div>
            </div>
            {st.txt && <div className={`vt-st ${st.ok ? 'ok' : 'bad'}`} style={{ marginBottom: 16 }}>{st.txt}</div>}

            <div className="bk-grid">
              <section className="adm-panel">
                <h2>Beléptetés</h2>
                <Scanner onCode={handle} />
                {R && <div className={`bp-res big ${R[0]}`} key={res.at}>
                  <b>{res.allapot === 'hiba' ? res.msg || R[1] : R[1]}</b>
                  {res.name && <span className="bp-res-n">{res.name}</span>}
                  {res.name && <span>{fmtNo(res.no)} · {KINDS[res.kind]}{res.team ? ' · ' + res.team : ''}{res.allapot === 'mar_bent' ? ' · belépett ' + hhmm(res.checked_in_at) : ''}</span>}
                </div>}
                <form className="bk-man" onSubmit={(e) => { e.preventDefault(); handle(manual); setManual(''); }}>
                  <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Kód vagy link kézzel" aria-label="Kód vagy link kézzel" />
                  <button type="submit" className="btn sm" disabled={!manual.trim()}>Ellenőrzés</button>
                </form>
              </section>

              <section className="adm-panel">
                <h2>Új belépők</h2>
                <div className="chips" role="radiogroup" aria-label="Belépő típusa">
                  {Object.entries(KINDS).map(([k, v]) => <button type="button" key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{v}</button>)}
                </div>
                <textarea className="bk-ta" rows={6} value={names} onChange={(e) => setNames(e.target.value)}
                  placeholder={'Soronként egy név. Csapattal: Név; Csapat\nMiracle; knb miracles\nTARNI; CCNA Certified Fraggers'} aria-label="Nevek" />
                <div className="adm-bar" style={{ marginTop: 12 }}>
                  <button type="button" className="btn" onClick={create} disabled={busy || !parsed.length}>{parsed.length ? `${parsed.length} belépő létrehozása` : 'Belépők létrehozása'}</button>
                </div>
                {ev && <div className="bk-ev">
                  <label className="bk-sw"><input type="checkbox" checked={!!ev.spectators_open} onChange={(e) => setEv({ spectators_open: e.target.checked })} /> Nézők igényelhetnek belépőt (mechwartesport.xyz/belepo)</label>
                  <label className="bk-lim">Nézői létszámkorlát
                    <input type="number" min="0" placeholder="nincs" defaultValue={ev.spectator_limit ?? ''} key={ev.spectator_limit ?? 'x'}
                      onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0); if (v !== (ev.spectator_limit ?? null)) setEv({ spectator_limit: v }); }} /></label>
                </div>}
              </section>
            </div>

            <section className="adm-panel">
              <div className="adm-bar">
                <h2 style={{ margin: 0 }}>Lista</h2>
                <div className="chips">
                  {[['all', 'Mind'], ['jatekos', 'Játékos'], ['szervezo', 'Szervező'], ['nezo', 'Néző'], ['in', 'Bent']].map(([k, v]) =>
                    <button type="button" key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{v}</button>)}
                </div>
                <div className="sp" />
                <input className="bk-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Keresés" aria-label="Keresés" />
                <button type="button" className="btn ghost sm" onClick={copyAll} disabled={!shown.length}>Linkek másolása</button>
                <button type="button" className="btn ghost sm ic" onClick={() => reload(evId)} aria-label="Frissítés"><Refresh size={18} /></button>
              </div>
              {!shown.length ? <div className="empty">Még nincs belépő ebben a listában.</div> : (
                <div className="bk-tw"><table className="bk-t">
                  <thead><tr><th>#</th><th>Név</th><th>Típus</th><th>Állapot</th><th /></tr></thead>
                  <tbody>{shown.map((x) => (
                    <tr key={x.id} className={x.revoked ? 'rev' : ''}>
                      <td className="num">{fmtNo(x.no)}</td>
                      <td><b>{x.name}</b>{x.team && <small>{x.team}</small>}{x.user_id && <small>Discordon igényelte</small>}</td>
                      <td><span className={`bk-k ${x.kind}`}>{KINDS[x.kind]}</span></td>
                      <td>{x.revoked ? <span className="bk-s bad">Visszavonva</span> : x.checked_in_at ? <span className="bk-s ok"><Check size={14} /> Bent {hhmm(x.checked_in_at)}</span> : <span className="bk-s">Még nem jött</span>}</td>
                      <td className="bk-act">
                        <button type="button" className="btn ghost sm" onClick={() => copy(x)}>Link</button>
                        <a className="btn ghost sm" href={ticketUrl(x.code)} target="_blank" rel="noreferrer">Megnyitás</a>
                        {x.checked_in_at && !x.revoked && <button type="button" className="btn ghost sm" onClick={() => patch(x, { checked_in_at: null, checked_in_by: null }, 'Beléptetés visszavonva')}>Kiléptetés</button>}
                        <button type="button" className="btn ghost sm" onClick={() => patch(x, { revoked: !x.revoked }, x.revoked ? 'Újra érvényes' : 'Visszavonva')}>{x.revoked ? 'Érvényesítés' : 'Visszavonás'}</button>
                        <button type="button" className="btn ghost sm ic" onClick={() => remove(x)} aria-label={`${x.name} törlése`}><Trash size={16} /></button>
                      </td>
                    </tr>))}
                  </tbody>
                </table></div>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
