'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, DEMO, signIn } from '../../lib/supabase';
import { MAPS, STATUS, SERVER, slots, hhmm, fmtMin, loadAll, myTeams, book, accept, cancel, connectPw, localDay, dayLabel } from '../../lib/scrim';
import { Avatar } from '../../components/Board';
import { Login, Logout, Check } from '../../components/icons';

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}

// demó mód (Supabase nélkül), hogy a felület kipróbálható legyen
function demoData() {
  const set = { enabled: true, days: [1, 2, 3, 4], start_min: 1020, end_min: 1320, slot_min: 120, max_per_week: 2, days_ahead: 14, min_ready: 5 };
  const sl = slots(set, []);
  const b = [];
  if (sl[0]?.slots[0]) b.push({ id: 'd1', no: 1, starts_at: sl[0].slots[0].start.toISOString(), ends_at: sl[0].slots[0].end.toISOString(), team1: 'drift', team2: 'knb miracles', invited: true, map: 'de_mirage', status: 'megerositett' });
  if (sl[1]?.slots[1]) b.push({ id: 'd2', no: 2, starts_at: sl[1].slots[1].start.toISOString(), ends_at: sl[1].slots[1].end.toISOString(), team1: 'NSG', team2: null, invited: false, map: null, status: 'nyitott', note: 'Nuke-ot gyakorolnánk' });
  if (sl[2]?.slots[0]) b.push({ id: 'd3', no: 3, starts_at: sl[2].slots[0].start.toISOString(), ends_at: sl[2].slots[0].end.toISOString(), team1: 'PatyiShock', team2: 'drift', invited: true, map: null, status: 'nyitott' });
  return { settings: set, blocks: [], bookings: b, teams: ['ANF', 'CCNA Certified Fraggers', 'drift', 'knb miracles', 'MC Isti Fan Club', 'Musor drop', 'NSG', 'One Tooth Team', 'PatyiShock', 'Perui pánsíposok', 'Rumogló FC', 'Spray & Pray (S&P)', 'Tel-Aviv ESL', 'ÜssFuss!'] };
}

export default function Scrim() {
  const [user, setUser] = useState(null);
  const [checked, setChecked] = useState(false);
  const [data, setData] = useState(null);
  const [mine, setMine] = useState([]);
  const [pw, setPw] = useState({});
  const [form, setForm] = useState(null);   // { start, end, label, team, opponent, map, note }
  const [st, setSt] = useState({ ok: true, txt: '' });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');

  const reload = useCallback(async () => {
    if (DEMO) { setData(demoData()); setMine(['drift']); return; }
    try {
      const [d, t] = await Promise.all([loadAll(), myTeams()]);
      setData(d); setMine(t);
      const own = d.bookings.filter((b) => ['megerositett', 'fut'].includes(b.status) && (t.includes(b.team1) || t.includes(b.team2)));
      const p = {}; for (const b of own) { try { p[b.id] = await connectPw(b.id); } catch {} } setPw(p);
    } catch (e) { setSt({ ok: false, txt: e.message || 'Nem sikerült betölteni.' }); }
  }, []);

  useEffect(() => {
    if (DEMO) { setUser({ name: 'Demó' }); setChecked(true); reload(); return; }
    const apply = async (session) => { const u = userFrom(session); setUser(u); setChecked(true); if (u) await reload(); };
    supabase.auth.getSession().then(({ data: d }) => apply(d.session));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') apply(s); });
    return () => sub.subscription.unsubscribe();
  }, [reload]);

  const days = useMemo(() => (data ? slots(data.settings, data.blocks) : []), [data]);
  const active = (data?.bookings || []).filter((b) => ['nyitott', 'megerositett', 'fut'].includes(b.status));
  const at = (s) => active.find((b) => new Date(b.starts_at) < s.end && new Date(b.ends_at) > s.start);
  const mineB = (data?.bookings || []).filter((b) => mine.includes(b.team1) || (b.team2 && mine.includes(b.team2)));
  const invites = mineB.filter((b) => b.status === 'nyitott' && b.invited && mine.includes(b.team2) && !mine.includes(b.team1));

  const run = async (fn, okTxt) => {
    if (DEMO) { setSt({ ok: true, txt: 'Demó módban nem ment semmit.' }); return; }
    setBusy(true);
    try { await fn(); setSt({ ok: true, txt: okTxt }); setForm(null); await reload(); }
    catch (e) { setSt({ ok: false, txt: e.message || 'Hiba történt.' }); }
    setBusy(false);
  };
  const doBook = () => run(() => book(form.team, form.start, form.opponent, form.map, form.note), form.opponent ? `Kihívás elküldve: ${form.opponent}. Ha elfogadják, itt látjátok a csatlakozási adatokat.` : 'Foglalás kész. Ha egy csapat elfogadja, itt látjátok a csatlakozási adatokat.');
  const myOther = (b) => mine.filter((t) => t !== b.team1);
  const copy = async (txt, id) => { try { await navigator.clipboard.writeText(txt); setCopied(id); setTimeout(() => setCopied(''), 2000); } catch {} };
  const logout = async () => { await supabase.auth.signOut(); };

  const BookingCard = ({ b }) => {
    const p = pw[b.id], line = `connect ${SERVER}; password ${p || '…'}`;
    const canCancel = ['nyitott', 'megerositett'].includes(b.status) && (mine.includes(b.team1) || mine.includes(b.team2));
    return (
      <div className={`sc-card ${b.status}`}>
        <div className="sc-ch"><b>{dayLabel(localDay(new Date(b.starts_at))).name} {new Date(b.starts_at).toLocaleDateString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric' })} · {hhmm(b.starts_at)}–{hhmm(b.ends_at)}</b><span className={`sc-st ${b.status}`}>{b.status === 'nyitott' && b.invited && mine.includes(b.team2) && !mine.includes(b.team1) ? 'Válaszotokra vár' : STATUS[b.status]}</span></div>
        <div className="sc-vs"><span>{b.team1}</span><i>vs</i><span>{b.team2 || 'bárki'}</span></div>
        <div className="sc-meta">{b.map ? MAPS[b.map] + ' · késkör' : 'Pályaválasztás a szerveren (vetó)'}{b.note ? ` · „${b.note}”` : ''}</div>
        {['megerositett', 'fut'].includes(b.status) && p && (
          <div className="sc-conn">
            <code>{line}</code>
            <button type="button" className="btn sm" onClick={() => copy(line, b.id)}>{copied === b.id ? <><Check size={16} /> Másolva</> : 'Másolás'}</button>
          </div>
        )}
        {b.status === 'megerositett' && <p className="sc-hint">A szerver a kezdés előtt 10 perccel magától betölti a meccset. Csatlakozzatok, majd mindenki írja be a chatbe: <b>.ready</b></p>}
        {b.status === 'nyitott' && !b.invited && mine.includes(b.team1) && <p className="sc-hint">Bármelyik csapat elfogadhatja. Ha a kezdésig senki nem fogadja el, magától törlődik.</p>}
        {b.status === 'nyitott' && b.invited && mine.includes(b.team1) && <p className="sc-hint">A(z) {b.team2} válaszára vár.</p>}
        <div className="sc-acts">
          {b.status === 'nyitott' && b.invited && mine.includes(b.team2) && !mine.includes(b.team1) && <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => accept(b.id, b.team2), 'Elfogadva! A csatlakozási adatok itt vannak.')}>Elfogadjuk</button>}
          {canCancel && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { if (window.confirm(b.status === 'nyitott' && b.invited && mine.includes(b.team2) ? 'Elutasítod a kihívást?' : 'Biztosan lemondod ezt a scrimet?')) run(() => cancel(b.id), 'Lemondva.'); }}>{b.status === 'nyitott' && b.invited && mine.includes(b.team2) && !mine.includes(b.team1) ? 'Elutasítjuk' : 'Lemondás'}</button>}
        </div>
      </div>
    );
  };

  return (
    <>
      <header className="top">
        <div className="row">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Scrimek</b></div>
          <div className="sp" />
          {user && !DEMO && (
            <div className="user">
              <Avatar name={user.name} url={user.avatar} />
              <span className="u-n">{user.name}</span>
              <button type="button" className="btn ghost" onClick={logout} aria-label="Kilépés"><Logout size={18} /></button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap sc">
        <section className="sc-hero in">
          <span className="kick">CS2 · GYAKORLÓMECCSEK</span>
          <h1>Scrimek a versenyszerveren</h1>
          <p>Hétköznap a versenyszerver szabad. A nevezett csapatok itt foglalhatnak időpontot tét nélküli gyakorlómeccsre egymás ellen. A szerver a kezdés előtt magától betölti a meccset, és csak a két csapat játékosai léphetnek be. A szabályzat itt is érvényes.</p>
        </section>

        {!checked && <div className="gate in"><p>Betöltés…</p></div>}
        {checked && !user && (
          <div className="gate in"><h2>Lépj be a Discord-fiókoddal</h2><p>Foglalni a csapatok nevezett tagjai tudnak, azzal a Discord-fiókkal, amivel neveztetek.</p>
            <button type="button" className="btn big" onClick={() => signIn('/scrim/')}><Login size={20} /> Belépés Discorddal</button></div>
        )}

        {checked && user && data && (
          <>
            {st.txt && <div className={`vt-st ${st.ok ? 'ok' : 'bad'}`} role="status">{st.txt}</div>}
            {!data.settings.enabled && <div className="sc-note">A scrimfoglalás most zárva van. Figyeld a Discordot.</div>}
            {mine.length === 0 && <div className="sc-note">A fiókod nincs egyik nevezett CS2-csapathoz sem rendelve, ezért csak nézni tudod a naptárat. Ha ez tévedés, írj egy szervezőnek.</div>}
            {mine.length > 0 && <div className="sc-note ok">Csapatod: <b>{mine.join(', ')}</b> · Hetente legfeljebb {data.settings.max_per_week} scrim csapatonként · {data.settings.slot_min % 60 ? data.settings.slot_min + ' perc' : data.settings.slot_min / 60 + ' óra'} / alkalom</div>}

            {invites.length > 0 && <section className="sc-sec"><h2>Kihívások nektek</h2><div className="sc-grid">{invites.map((b) => <BookingCard key={b.id} b={b} />)}</div></section>}
            {mineB.filter((b) => !invites.includes(b) && b.status !== 'lemondva').length > 0 && (
              <section className="sc-sec"><h2>Scrimjeitek</h2><div className="sc-grid">{mineB.filter((b) => !invites.includes(b) && b.status !== 'lemondva').map((b) => <BookingCard key={b.id} b={b} />)}</div></section>
            )}

            <section className="sc-sec">
              <h2>Naptár</h2>
              {days.length === 0 && <div className="empty">Most nincs foglalható időpont.</div>}
              <div className="sc-days">
                {days.map((d) => (
                  <div className="sc-day" key={d.day}>
                    <div className="sc-dh"><b>{d.name}</b><span>{d.short}</span></div>
                    {d.blocked && <div className="sc-blk">Lezárva · {d.blocked}</div>}
                    {d.slots.map((s) => {
                      const b = at(s); const k = s.start.toISOString();
                      const openForMe = b && b.status === 'nyitott' && !b.invited && myOther(b).length > 0 && data.settings.enabled;
                      return (
                        <div key={k} className={`sc-slot ${b ? 'taken ' + b.status : 'free'}`}>
                          <span className="sc-t">{s.label}</span>
                          {!b && <>
                            <span className="sc-free">Szabad</span>
                            {mine.length > 0 && data.settings.enabled && <button type="button" className="btn sm" onClick={() => setForm({ ...s, team: mine[0], opponent: '', map: '', note: '' })}>Foglalás</button>}
                          </>}
                          {b && <span className="sc-who"><b>{b.team1}</b> vs <b>{b.team2 || (b.status === 'nyitott' ? 'bárki' : '?')}</b>{b.status === 'nyitott' && !b.invited && <em>nyitott</em>}{b.status === 'nyitott' && b.invited && <em>kihívás</em>}</span>}
                          {openForMe && <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => accept(b.id, myOther(b)[0]), 'Elfogadva! A csatlakozási adatok fent vannak.')}>Elfogadom</button>}
                          {form && form.start.getTime() === s.start.getTime() && (
                            <form className="sc-form" onSubmit={(e) => { e.preventDefault(); doBook(); }}>
                              {mine.length > 1 && <label>Csapat<select value={form.team} onChange={(e) => setForm({ ...form, team: e.target.value })}>{mine.map((t) => <option key={t}>{t}</option>)}</select></label>}
                              <label>Ellenfél<select value={form.opponent} onChange={(e) => setForm({ ...form, opponent: e.target.value })}>
                                <option value="">Nyitott: bármelyik csapat elfogadhatja</option>
                                {data.teams.filter((t) => t !== form.team).map((t) => <option key={t} value={t}>Kihívás: {t}</option>)}
                              </select></label>
                              <label>Pálya<select value={form.map} onChange={(e) => setForm({ ...form, map: e.target.value })}>
                                <option value="">Vetó a szerveren</option>
                                {Object.entries(MAPS).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}
                              </select></label>
                              <label className="wide">Megjegyzés (nem kötelező)<input maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="pl. Nuke-ot gyakorolnánk" /></label>
                              <div className="sc-fa"><button type="submit" className="btn" disabled={busy}>Foglalás · {s.label}</button><button type="button" className="btn ghost" onClick={() => setForm(null)}>Mégse</button></div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>

            <section className="sc-sec sc-rules">
              <h2>Tudnivalók</h2>
              <ul>
                <li>A foglalás nyitott (bármelyik csapat elfogadhatja) vagy kihívás (egy konkrét csapatnak). Amíg nincs elfogadva, nem kerül a szerverre.</li>
                <li>Elfogadás után itt látjátok a szerver címét és az egyszeri jelszót. Csak a két csapat nevezett játékosai tudnak belépni.</li>
                <li>A sáv végén a szerver magától lezárja a meccset, ezért időben kezdjetek.</li>
                <li>Ha mégsem jöttök, mondjátok le, hogy más foglalhasson. A versenyszabályzat a scrimeken is érvényes.</li>
              </ul>
            </section>
          </>
        )}
      </main>
    </>
  );
}
