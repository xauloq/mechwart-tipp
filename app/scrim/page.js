'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase, DEMO, signIn } from '../../lib/supabase';
import {
  MAPS, SERVER, DAYS, hhmm, fmtMin, budapest, dayLabel, localDay, weekDays, slotTimes, until, teamHue, initials,
  loadAll, loadMatches, myTeams, book, accept, cancel, connectPw,
} from '../../lib/scrim';
import { Avatar } from '../../components/Board';
import { Login, Logout, Check, ChevL, Chev, Clock, Users, Shield, Plus } from '../../components/icons';

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}
const LABEL = { nyitott: 'Ellenfélre vár', megerositett: 'Megerősítve', fut: 'Élő', lezart: 'Lezárult', lemondva: 'Lemondva' };

// ---------- demó (Supabase nélkül) ----------
function demo() {
  const set = { enabled: true, days: [1, 2, 3, 4], start_min: 1020, end_min: 1320, slot_min: 120, max_per_week: 2, days_ahead: 14, min_ready: 5 };
  const w1 = weekDays(1);
  const iso = (d, m) => budapest(d, m).toISOString(), end = (d, m) => budapest(d, m + 120).toISOString();
  const a = w1[0], b = w1[1], c = w1[2];
  return {
    data: {
      settings: set, blocks: [{ day: w1[4], reason: 'CS2 3. kör' }],
      bookings: [
        { id: 'd1', no: 1, starts_at: iso(a, 1020), ends_at: end(a, 1020), team1: 'drift', team2: 'knb miracles', invited: true, map: 'de_mirage', status: 'megerositett' },
        { id: 'd2', no: 2, starts_at: iso(b, 1140), ends_at: end(b, 1140), team1: 'NSG', team2: null, invited: false, map: null, status: 'nyitott', note: 'Nuke-ot gyakorolnánk' },
        { id: 'd3', no: 3, starts_at: iso(c, 1020), ends_at: end(c, 1020), team1: 'PatyiShock', team2: 'drift', invited: true, map: null, status: 'nyitott' },
        { id: 'd4', no: 4, starts_at: iso(w1[3], 1140), ends_at: end(w1[3], 1140), team1: 'CCNA Certified Fraggers', team2: 'MC Isti Fan Club', invited: false, map: 'de_inferno', status: 'megerositett' },
      ],
      teams: ['ANF', 'CCNA Certified Fraggers', 'drift', 'knb miracles', 'MC Isti Fan Club', 'Musor drop', 'NSG', 'One Tooth Team', 'PatyiShock', 'Perui pánsíposok', 'Rumogló FC', 'Spray & Pray (S&P)', 'Tel-Aviv ESL', 'ÜssFuss!'],
    },
    mine: ['drift'], pw: { d1: 'aca41b4099' },
    matches: [{ id: 'm1', game: 'cs2', team1: 'drift', team2: 'Tel-Aviv ESL', kickoff: iso(w1[4], 1080) }, { id: 'm2', game: 'cs2', team1: 'PatyiShock', team2: 'One Tooth Team', kickoff: iso(w1[4], 1155) }],
  };
}

const Badge = ({ name }) => <span className="sk-bd" style={{ '--h': teamHue(name) }} aria-hidden="true">{initials(name)}</span>;

export default function Scrim() {
  const [user, setUser] = useState(null);
  const [checked, setChecked] = useState(false);
  const [data, setData] = useState(null);
  const [mine, setMine] = useState([]);
  const [pw, setPw] = useState({});
  const [matches, setMatches] = useState([]);
  const [week, setWeek] = useState(0);
  const [day, setDay] = useState(null);          // telefonon a kiválasztott nap
  const [panel, setPanel] = useState(null);      // { kind: 'new', start, end } | { kind: 'b', id }
  const [form, setForm] = useState({ team: '', opponent: '', map: '', note: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [, tick] = useState(0);
  const panelRef = useRef(null);

  const reload = useCallback(async () => {
    if (DEMO) { const d = demo(); setData(d.data); setMine(d.mine); setPw(d.pw); setMatches(d.matches); return; }
    try {
      const [d, t] = await Promise.all([loadAll(), myTeams()]);
      setData(d); setMine(t);
      const own = d.bookings.filter((b) => ['megerositett', 'fut'].includes(b.status) && (t.includes(b.team1) || t.includes(b.team2)));
      const p = {}; await Promise.all(own.map(async (b) => { try { p[b.id] = await connectPw(b.id); } catch {} })); setPw(p);
    } catch (e) { setMsg({ ok: false, txt: e.message || 'Nem sikerült betölteni.' }); }
  }, []);

  useEffect(() => {
    if (DEMO) { setUser({ name: 'Demó' }); setChecked(true); reload(); return; }
    const apply = async (session) => { const u = userFrom(session); setUser(u); setChecked(true); if (u) await reload(); };
    supabase.auth.getSession().then(({ data: d }) => apply(d.session));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') apply(s); });
    const iv = setInterval(() => tick((x) => x + 1), 60000);
    return () => { sub.subscription.unsubscribe(); clearInterval(iv); };
  }, [reload]);

  const set = data?.settings;
  const days = useMemo(() => weekDays(week), [week]);
  const times = useMemo(() => slotTimes(set), [set]);
  const maxWeek = set ? Math.ceil((set.days_ahead + 7) / 7) - 1 : 2;

  // a hét meccsei (tippoldal) – csak élesben kell lekérni
  useEffect(() => {
    if (DEMO || !user) return;
    loadMatches(budapest(days[0], 0).toISOString(), budapest(days[6], 1440).toISOString()).then(setMatches).catch(() => {});
  }, [days, user]);
  useEffect(() => { if (!day || !days.includes(day)) setDay(days.find((d) => d >= localDay(new Date())) || days[0]); }, [days, day]);
  const [autoWeek, setAutoWeek] = useState(false);
  useEffect(() => {
    if (!set || autoWeek) return;
    setAutoWeek(true);
    const left = weekDays(0).some((d) => set.days.includes(dayLabel(d).iso) && slotTimes(set).some((m) => budapest(d, m).getTime() > Date.now() + 30 * 60000));
    if (!left) setWeek(1);
  }, [set, autoWeek]);

  const blocks = useMemo(() => new Map((data?.blocks || []).map((b) => [b.day, b.reason || 'Lezárva'])), [data]);
  const live = (data?.bookings || []).filter((b) => ['nyitott', 'megerositett', 'fut'].includes(b.status));
  const at = (s, e) => live.find((b) => new Date(b.starts_at) < e && new Date(b.ends_at) > s);
  const isMine = (b) => mine.includes(b.team1) || (b.team2 && mine.includes(b.team2));
  const invites = live.filter((b) => b.status === 'nyitott' && b.invited && mine.includes(b.team2));
  const next = live.filter((b) => ['megerositett', 'fut'].includes(b.status) && isMine(b)).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const waiting = live.filter((b) => b.status === 'nyitott' && mine.includes(b.team1) && !invites.includes(b));
  const sel = panel?.kind === 'b' ? (data?.bookings || []).find((b) => b.id === panel.id) : null;

  // panel nyitás / zárás
  const openNew = (start, end) => { setForm({ team: mine[0] || '', opponent: '', map: '', note: '' }); setPanel({ kind: 'new', start, end }); };
  const openB = (b) => setPanel({ kind: 'b', id: b.id });
  const close = () => setPanel(null);
  useEffect(() => {
    if (!panel) return;
    const k = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k); setTimeout(() => panelRef.current?.focus(), 30);
    return () => window.removeEventListener('keydown', k);
  }, [panel]);

  const run = async (fn, okTxt) => {
    if (DEMO) { setMsg({ ok: true, txt: 'Demó módban nem ment semmit.' }); close(); return; }
    setBusy(true);
    try { await fn(); setMsg({ ok: true, txt: okTxt }); close(); await reload(); }
    catch (e) { setMsg({ ok: false, txt: e.message || 'Hiba történt.' }); }
    setBusy(false);
  };
  const copy = async (txt, id) => { try { await navigator.clipboard.writeText(txt); setCopied(id); setTimeout(() => setCopied(''), 2000); } catch {} };
  const conn = (id) => `connect ${SERVER}; password ${pw[id] || '…'}`;
  const when = (b) => `${dayLabel(localDay(new Date(b.starts_at))).name} ${hhmm(b.starts_at)}–${hhmm(b.ends_at)}`;

  // ---------- egy cella ----------
  const cell = (d, m) => {
    const lab = dayLabel(d), start = budapest(d, m), end = budapest(d, m + set.slot_min);
    const b = at(start, end);
    const allowed = set.days.includes(lab.iso) && !blocks.has(d);
    const past = start.getTime() < Date.now() + 30 * 60000;
    if (b) {
      const me = isMine(b);
      const st = b.status === 'nyitott' ? (b.invited ? 'invite' : 'open') : b.status;
      return (
        <button type="button" key={d + m} className={`sk-c bk ${st}${me ? ' me' : ''}`} onClick={() => openB(b)} aria-label={`${hhmm(b.starts_at)} ${b.team1} – ${b.team2 || 'bárki'}, ${LABEL[b.status]}`}>
          <span className="sk-tm"><Badge name={b.team1} /><b>{b.team1}</b></span>
          <span className="sk-tm">{b.team2 ? <><Badge name={b.team2} /><b>{b.team2}</b></> : <em>bárki elfogadhatja</em>}</span>
          <span className="sk-pill">{b.status === 'fut' ? '● Élő' : b.status === 'nyitott' ? (b.invited ? 'Kihívás' : 'Nyitott') : 'Megerősítve'}</span>
        </button>
      );
    }
    if (!allowed) return <div key={d + m} className="sk-c off" aria-hidden="true" />;
    if (past) return <div key={d + m} className="sk-c past" aria-hidden="true" />;
    const can = mine.length > 0 && set.enabled;
    return can
      ? <button type="button" key={d + m} className="sk-c free" onClick={() => openNew(start, end)} aria-label={`${lab.name} ${fmtMin(m)}: szabad, foglalás`}><Plus size={16} /><span>Szabad</span></button>
      : <div key={d + m} className="sk-c free ro"><span>Szabad</span></div>;
  };

  const dayHead = (d) => {
    const lab = dayLabel(d), today = d === localDay(new Date());
    const ms = matches.filter((x) => localDay(new Date(x.kickoff)) === d);
    return (
      <div key={'h' + d} className={`sk-dh${today ? ' today' : ''}`}>
        <span className="sk-dn">{lab.name}</span><span className="sk-dd">{lab.short}</span>
        {blocks.has(d) && <span className="sk-tag red">{blocks.get(d)}</span>}
        {ms.length > 0 && <span className="sk-tag" title={ms.map((x) => `${hhmm(x.kickoff)} ${x.team1} – ${x.team2}`).join('\n')}>{ms[0].game === 'lol' ? 'LoL' : 'CS2'} · {ms.length} meccs</span>}
      </div>
    );
  };

  return (
    <>
      <header className="top">
        <div className="row">
          <Link href="/" className="home-link" aria-label="Vissza a főoldalra">
            <div className="mark" />
            <div className="brand"><small>MECHWART</small><b>Scrimek</b></div>
          </Link>
          <div className="sp" />
          <Link href="/" className="btn ghost sm back-home"><ChevL size={16} /><span>Főoldal</span></Link>
          {user && !DEMO && (
            <div className="user">
              <Avatar name={user.name} url={user.avatar} />
              <span className="u-n">{user.name}</span>
              <button type="button" className="btn ghost" onClick={() => supabase.auth.signOut()} aria-label="Kilépés"><Logout size={18} /></button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap sk">
        <section className="sk-hero">
          <div>
            <span className="kick">CS2 · GYAKORLÓMECCSEK</span>
            <h1>Scrimek</h1>
            <p>Foglaljatok időpontot a versenyszerverre, és játsszatok egy másik csapat ellen, tét nélkül.</p>
          </div>
          <ol className="sk-steps" aria-label="Így működik">
            <li><span>1</span><b>Foglaljatok</b><small>szabad sávot a naptárban</small></li>
            <li><span>2</span><b>Elfogadják</b><small>egy másik csapat vagy akit kihívtatok</small></li>
            <li><span>3</span><b>Csatlakozzatok</b><small>a kapott jelszóval, majd <code>.ready</code></small></li>
          </ol>
        </section>

        {set && (
          <ul className="sk-rules" aria-label="Szabályok">
            <li><Clock size={16} />{set.slot_min % 60 ? `${set.slot_min} perc` : `${set.slot_min / 60} óra`} / alkalom</li>
            <li><Users size={16} />heti {set.max_per_week} scrim csapatonként</li>
            <li><Shield size={16} />csak a nevezett játékosok léphetnek be</li>
            <li><Check size={16} />a szerver magától indít és zár</li>
          </ul>
        )}

        {!checked && <div className="gate in"><p>Betöltés…</p></div>}
        {checked && !user && (
          <div className="gate in"><h2>Lépj be a Discord-fiókoddal</h2><p>Foglalni a csapatok nevezett tagjai tudnak, azzal a fiókkal, amivel neveztetek.</p>
            <button type="button" className="btn big" onClick={() => signIn('/scrim/')}><Login size={20} /> Belépés Discorddal</button></div>
        )}

        {checked && user && data && (
          <>
            {msg && <div className={`vt-st ${msg.ok ? 'ok' : 'bad'} sk-msg`} role="status"><span>{msg.txt}</span><button type="button" aria-label="Bezárás" onClick={() => setMsg(null)}>×</button></div>}
            {!set.enabled && <div className="sk-info">A foglalás most zárva van. Figyeld a Discordot.</div>}
            {mine.length === 0 && <div className="sk-info">A fiókod nincs nevezett CS2-csapathoz rendelve, ezért csak nézni tudod a naptárat.</div>}

            {(invites.length > 0 || next || waiting.length > 0) && (
              <section className="sk-bar" aria-label="Saját scrimek">
                {invites.map((b) => (
                  <div className="sk-row invite" key={b.id}>
                    <span className="sk-lbl">Kihívás</span>
                    <span className="sk-what"><b>{b.team1}</b> kihívott titeket · {when(b)}{b.map ? ` · ${MAPS[b.map]}` : ''}</span>
                    <span className="sk-act">
                      <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => accept(b.id, b.team2), 'Elfogadva! A csatlakozási adatok fent vannak.')}>Elfogadjuk</button>
                      <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(() => cancel(b.id), 'Elutasítva.')}>Elutasítjuk</button>
                    </span>
                  </div>
                ))}
                {next && (
                  <div className={`sk-row next${next.status === 'fut' ? ' live' : ''}`}>
                    <span className="sk-lbl">{next.status === 'fut' ? '● Most megy' : 'Következő scrim'}</span>
                    <span className="sk-what"><b>{next.team1}</b> vs <b>{next.team2}</b> · {when(next)} · <em>{next.status === 'fut' ? 'a szerver kész' : until(next.starts_at)}</em></span>
                    {pw[next.id] && <span className="sk-act sk-conn"><code>{conn(next.id)}</code>
                      <button type="button" className="btn sm" onClick={() => copy(conn(next.id), 'n')}>{copied === 'n' ? <><Check size={16} /> Másolva</> : 'Másolás'}</button></span>}
                  </div>
                )}
                {waiting.map((b) => (
                  <button type="button" className="sk-row wait" key={b.id} onClick={() => openB(b)}>
                    <span className="sk-lbl">Válaszra vár</span>
                    <span className="sk-what">{when(b)} · {b.invited ? <>kihívtátok: <b>{b.team2}</b></> : 'nyitott, bármelyik csapat elfogadhatja'}</span>
                    <span className="sk-act"><Chev size={18} /></span>
                  </button>
                ))}
              </section>
            )}

            <section className="sk-cal" aria-label="Naptár">
              <div className="sk-tool">
                <button type="button" className="btn ghost sm ic" onClick={() => setWeek((w) => Math.max(0, w - 1))} disabled={week === 0} aria-label="Előző hét"><ChevL size={18} /></button>
                <h2>{week === 0 ? 'Ez a hét' : week === 1 ? 'Jövő hét' : `${week} hét múlva`} <small>{dayLabel(days[0]).short} – {dayLabel(days[6]).short}</small></h2>
                <button type="button" className="btn ghost sm ic" onClick={() => setWeek((w) => Math.min(maxWeek, w + 1))} disabled={week >= maxWeek} aria-label="Következő hét"><Chev size={18} /></button>
                <div className="sp" />
                <ul className="sk-leg" aria-label="Jelmagyarázat">
                  <li><i className="free" />szabad</li><li><i className="open" />ellenfélre vár</li><li><i className="ok" />megerősítve</li><li><i className="me" />a tiétek</li>
                </ul>
              </div>

              {/* asztali: heti rács */}
              <div className="sk-grid">
                <div className="sk-corner" />
                {days.map((d) => dayHead(d))}
                {times.map((m) => [
                  <div className="sk-t" key={'t' + m}>{fmtMin(m)}<small>{fmtMin(m + set.slot_min)}</small></div>,
                  ...days.map((d) => cell(d, m)),
                ])}
              </div>

              {/* telefon: napválasztó + lista */}
              <div className="sk-mob">
                <div className="sk-tabs" role="tablist">
                  {days.map((d) => { const l = dayLabel(d); return (
                    <button type="button" role="tab" key={d} aria-selected={day === d} className={!set.days.includes(l.iso) || blocks.has(d) ? 'off' : ''} onClick={() => setDay(d)}>
                      <b>{DAYS[l.iso - 1].slice(0, 2)}</b><small>{l.short.replace(/\.$/, '')}</small></button>); })}
                </div>
                {day && <>{dayHead(day)}
                  {set.days.includes(dayLabel(day).iso) && !blocks.has(day)
                    ? times.map((m) => <div className="sk-mr" key={m}><div className="sk-t">{fmtMin(m)}<small>{fmtMin(m + set.slot_min)}</small></div>{cell(day, m)}</div>)
                    : <div className="sk-none">{blocks.get(day) || 'Ezen a napon nincs scrim.'}</div>}</>}
              </div>
            </section>
          </>
        )}
      </main>

      {panel && set && (
        <>
          <div className="sk-scrim" onClick={close} aria-hidden="true" />
          <aside className="sk-panel" role="dialog" aria-modal="true" aria-label={panel.kind === 'new' ? 'Új scrim' : 'Scrim részletei'} tabIndex={-1} ref={panelRef}>
            <button type="button" className="sk-x" onClick={close} aria-label="Bezárás">×</button>

            {panel.kind === 'new' && (
              <form onSubmit={(e) => { e.preventDefault(); run(() => book(form.team, panel.start, form.opponent, form.map, form.note),
                form.opponent ? `Kihívás elküldve a(z) ${form.opponent} csapatnak.` : 'Foglalva! Ha egy csapat elfogadja, fent megjelenik a csatlakozás.'); }}>
                <span className="kick">ÚJ SCRIM</span>
                <h2>{dayLabel(localDay(panel.start)).name} {hhmm(panel.start)}–{hhmm(panel.end)}</h2>
                <p className="sk-sub">{dayLabel(localDay(panel.start)).short}</p>
                {mine.length > 1
                  ? <label className="sk-f">Csapatotok<select value={form.team} onChange={(e) => setForm({ ...form, team: e.target.value, opponent: form.opponent === e.target.value ? '' : form.opponent })}>{mine.map((t) => <option key={t}>{t}</option>)}</select></label>
                  : <div className="sk-me"><Badge name={form.team} /><b>{form.team}</b></div>}

                <div className="sk-seg" role="radiogroup" aria-label="Ki ellen">
                  <button type="button" role="radio" aria-checked={!form.opponent} onClick={() => setForm({ ...form, opponent: '' })}><b>Nyitott</b><small>bármelyik csapat elfogadhatja</small></button>
                  <button type="button" role="radio" aria-checked={!!form.opponent} onClick={() => setForm({ ...form, opponent: form.opponent || data.teams.find((t) => t !== form.team) || '' })}><b>Kihívás</b><small>egy konkrét csapatnak</small></button>
                </div>
                {!!form.opponent && <label className="sk-f">Ellenfél<select value={form.opponent} onChange={(e) => setForm({ ...form, opponent: e.target.value })}>{data.teams.filter((t) => t !== form.team).map((t) => <option key={t}>{t}</option>)}</select></label>}

                <details className="sk-more">
                  <summary>Pálya és megjegyzés <small>{form.map ? MAPS[form.map] : 'vetó a szerveren'}</small></summary>
                  <label className="sk-f">Pálya<select value={form.map} onChange={(e) => setForm({ ...form, map: e.target.value })}>
                    <option value="">Vetó a szerveren</option>{Object.entries(MAPS).map(([k, v]) => <option key={k} value={k}>{v} (késkör)</option>)}</select></label>
                  <label className="sk-f">Megjegyzés<input maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="pl. Nuke-ot gyakorolnánk" /></label>
                </details>

                <button type="submit" className="btn big sk-go" disabled={busy || !form.team}>{busy ? 'Foglalás…' : form.opponent ? 'Kihívás küldése' : 'Foglalás'}</button>
                <p className="sk-fine">Ha a kezdésig senki nem fogadja el, a foglalás magától törlődik.</p>
              </form>
            )}

            {sel && (() => {
              const me = isMine(sel);
              const acceptAs = sel.invited ? sel.team2 : mine.find((t) => t !== sel.team1);
              const canAccept = sel.status === 'nyitott' && set.enabled && !!acceptAs && (!sel.invited || mine.includes(sel.team2));
              return (
                <div>
                  <span className={`sk-pill big ${sel.status}`}>{sel.status === 'nyitott' ? (sel.invited ? 'Kihívás' : 'Nyitott') : LABEL[sel.status]}</span>
                  <h2 className="sk-vs"><span><Badge name={sel.team1} />{sel.team1}</span><i>vs</i><span>{sel.team2 ? <><Badge name={sel.team2} />{sel.team2}</> : <em>bárki</em>}</span></h2>
                  <dl className="sk-dl">
                    <div><dt>Időpont</dt><dd>{when(sel)}<small>{dayLabel(localDay(new Date(sel.starts_at))).short} · {until(sel.starts_at)}</small></dd></div>
                    <div><dt>Pálya</dt><dd>{sel.map ? `${MAPS[sel.map]} · késkör` : 'Vetó a szerveren'}</dd></div>
                    {sel.note && <div><dt>Megjegyzés</dt><dd>„{sel.note}”</dd></div>}
                  </dl>
                  {me && pw[sel.id] && (
                    <div className="sk-conn box"><code>{conn(sel.id)}</code>
                      <button type="button" className="btn sm" onClick={() => copy(conn(sel.id), 'p')}>{copied === 'p' ? <><Check size={16} /> Másolva</> : 'Másolás'}</button></div>
                  )}
                  {me && sel.status === 'megerositett' && <p className="sk-fine">A kezdés előtt 10 perccel betölt a meccs. Csatlakozzatok, és mindenki írja be: <code>.ready</code></p>}
                  <div className="sk-pa">
                    {canAccept && <button type="button" className="btn big" disabled={busy} onClick={() => run(() => accept(sel.id, acceptAs), 'Elfogadva! A csatlakozási adatok fent vannak.')}>Elfogadjuk{mine.length > 1 ? ` (${acceptAs})` : ''}</button>}
                    {me && ['nyitott', 'megerositett'].includes(sel.status) && (
                      <button type="button" className="btn ghost" disabled={busy} onClick={() => { if (window.confirm('Biztosan lemondjátok?')) run(() => cancel(sel.id), 'Lemondva.'); }}>
                        {sel.status === 'nyitott' && sel.invited && mine.includes(sel.team2) && !mine.includes(sel.team1) ? 'Elutasítjuk' : 'Lemondás'}</button>
                    )}
                  </div>
                </div>
              );
            })()}
          </aside>
        </>
      )}
    </>
  );
}
