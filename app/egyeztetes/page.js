'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase, DEMO, signIn, asset } from '../../lib/supabase';
import {
  myMatches, messages as loadMessages, send, propose, answer, withdraw, approve, removeMsg, markRead, checkSlot, subscribeThread,
  fmtWhen, fmtTime, fmtAgo, TIMES, slotIso, todayLocal, pushSupported, pushState, enablePush, disablePush, isIOS, isStandalone,
} from '../../lib/egyeztetes';
import TeamBadge from '../../components/TeamBadge';
import { Avatar } from '../../components/Board';
import { Login, Logout, ChevL, Send, Cal, Bell, Check, Trash, Chat, Shield } from '../../components/icons';

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}
const PENDING = { nyitott: 'Javaslat vár válaszra', elfogadva: 'Jóváhagyásra vár' };
const STATUS = { nyitott: 'Válaszra vár', elfogadva: 'Elfogadva · jóváhagyásra vár', jovahagyva: 'Jóváhagyva', elutasitva: 'Elutasítva', visszavonva: 'Visszavonva' };

// ---------- demó ----------
function demoData() {
  const d = (h, days = 3) => { const t = new Date(); t.setDate(t.getDate() + days); t.setHours(h, h % 1 ? 30 : 0, 0, 0); return t.toISOString(); };
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const list = [
    { id: 'cs-r3-302', game: 'cs2', round: 'Svájci 3. kör', team1: 'knb miracles', team2: 'Rumogló FC', kickoff: d(19), side: 1, unread: 2, last_at: ago(4), last_body: 'Időpont-javaslat', pending: 'nyitott' },
    { id: 'cs-r3-304', game: 'cs2', round: 'Svájci 3. kör', team1: 'Spray & Pray (S&P)', team2: 'ANF', kickoff: d(18, 6), side: null, unread: 0, last_at: ago(300), last_body: 'Szuper, köszi!', pending: null },
    { id: 'cs-r3-307', game: 'cs2', round: 'Svájci 3. kör', team1: 'PatyiShock', team2: 'One Tooth Team', kickoff: d(19, 5), side: null, unread: 0, last_at: null, last_body: null, pending: null },
  ];
  const msgs = {
    'cs-r3-302': [
      { id: 'a', side: 2, kind: 'text', body: 'Szia! Nekünk péntek este csak 19:15 jó, két emberünk később nem ér rá.', created_at: ago(95), author_name: 'Texaskolbász', is_me: false, is_admin: false },
      { id: 'b', side: 1, kind: 'text', body: 'Nálunk 19:15-kor két ember hiányzik. Hétfő vagy kedd este?', created_at: ago(60), author_name: 'desired', is_me: true, is_admin: false },
      { id: 'c', side: 1, kind: 'proposal', body: 'Ezek közül bármelyik jó nekünk.', slots: [d(19.5, 5), d(20.25 + 0, 6)], status: 'nyitott', created_at: ago(5), author_name: 'desired', is_me: true, is_admin: false },
      { id: 'd', side: null, kind: 'text', body: 'Kedden 18:00-kor az S&P – ANF megy, utána szabad a szerver.', created_at: ago(4), author_name: 'delta', is_me: false, is_admin: true },
    ],
    'cs-r3-304': [{ id: 'e', side: 1, kind: 'text', body: 'Szuper, köszi!', created_at: ago(300), author_name: 'Najdzsi', is_me: false, is_admin: false }],
  };
  return { list, msgs };
}

const sideClass = (s) => (s === 1 ? 's1' : s === 2 ? 's2' : 's0');

export default function Egyeztetes() {
  const [user, setUser] = useState(null);
  const [checked, setChecked] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [list, setList] = useState(null);
  const [cur, setCur] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [prop, setProp] = useState(null);          // { rows: [{day, time, err}], note }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [push, setPush] = useState('unsupported');
  const endRef = useRef(null);
  const demo = useMemo(() => (DEMO ? demoData() : null), []);

  const match = useMemo(() => (list || []).find((m) => m.id === cur) || null, [list, cur]);

  const loadList = useCallback(async () => {
    if (DEMO) { setList(demo.list); return; }
    try { setList(await myMatches()); } catch (e) { setErr(e.message); setList([]); }
  }, [demo]);

  const loadThread = useCallback(async (id) => {
    if (!id) return;
    if (DEMO) { setMsgs(demo.msgs[id] || []); return; }
    try { setMsgs(await loadMessages(id)); markRead(id).catch(() => {}); } catch (e) { setErr(e.message); }
  }, [demo]);

  // belépés
  useEffect(() => {
    if (DEMO) { setUser({ name: 'desired' }); setAdmin(true); setChecked(true); loadList(); return; }
    const apply = async (session) => {
      const u = userFrom(session); setUser(u); setChecked(true);
      if (u) { const { data } = await supabase.rpc('is_admin'); setAdmin(data === true); loadList(); }
    };
    supabase.auth.getSession().then(({ data: d }) => apply(d.session));
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') apply(s); });
    return () => sub.subscription.unsubscribe();
  }, [loadList]);

  // a kiválasztott meccs a címsorban (#meccs-id), hogy értesítésből is oda lehessen ugrani
  useEffect(() => {
    const read = () => setCur(decodeURIComponent(window.location.hash.slice(1)) || null);
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (!list || cur || !list.length) return;
    if (window.matchMedia('(min-width: 900px)').matches) setCur(list[0].id);
  }, [list, cur]);

  useEffect(() => {
    setMsgs([]); setProp(null); setErr(null);
    if (!cur || !user) return;
    loadThread(cur);
    if (DEMO) return;
    const off = subscribeThread(cur, () => { loadThread(cur); loadList(); });
    const iv = setInterval(() => loadThread(cur), 30000);
    return () => { off(); clearInterval(iv); };
  }, [cur, user, loadThread, loadList]);

  useEffect(() => { if (!user || DEMO) return; const iv = setInterval(loadList, 30000); return () => clearInterval(iv); }, [user, loadList]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);
  useEffect(() => { if (!DEMO) pushState().then(setPush).catch(() => setPush('unsupported')); }, [user]);

  const open = (id) => { window.location.hash = encodeURIComponent(id); };
  const back = () => { history.replaceState(null, '', window.location.pathname); setCur(null); };

  const run = async (fn) => {
    setBusy(true); setErr(null);
    try { await fn(); await Promise.all([loadThread(cur), loadList()]); } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const onSend = (e) => {
    e.preventDefault();
    const b = text.trim(); if (!b) return;
    if (DEMO) { setMsgs((m) => [...m, { id: String(Math.random()), side: match.side, kind: 'text', body: b, created_at: new Date().toISOString(), author_name: user.name, is_me: true }]); setText(''); return; }
    run(async () => { await send(cur, b); setText(''); });
  };

  // ---------- javaslat ----------
  const newProp = () => setProp({ rows: [{ day: '', time: '18:00', err: null }], note: '' });
  const setRow = (i, patch) => setProp((p) => ({ ...p, rows: p.rows.map((r, j) => (j === i ? { ...r, ...patch, err: undefined } : r)) }));
  useEffect(() => {
    if (!prop || DEMO) return;
    const t = setTimeout(async () => {
      const rows = await Promise.all(prop.rows.map(async (r) => {
        if (!r.day || r.err !== undefined) return r;
        try { return { ...r, err: (await checkSlot(cur, slotIso(r.day, r.time))) || null }; } catch (e) { return { ...r, err: e.message }; }
      }));
      if (rows.some((r, i) => r !== prop.rows[i])) setProp((p) => ({ ...p, rows }));
    }, 350);
    return () => clearTimeout(t);
  }, [prop, cur]);
  const propOk = prop && prop.rows.length > 0 && prop.rows.every((r) => r.day && r.err === null);
  const submitProp = (e) => {
    e.preventDefault(); if (!propOk) return;
    run(async () => { await propose(cur, prop.rows.map((r) => slotIso(r.day, r.time)), prop.note.trim()); setProp(null); });
  };

  const notifToggle = async () => {
    setErr(null);
    try { if (push === 'on') { await disablePush(); } else { await enablePush(); } setPush(await pushState()); } catch (e) { setErr(e.message); }
  };

  // ---------- nézetek ----------
  const header = (
    <header className="top">
      <div className="row">
        <Link href="/" className="home-link" aria-label="Vissza a főoldalra">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Egyeztetés</b></div>
        </Link>
        <div className="sp" />
        <Link href="/" className="btn ghost sm back-home"><ChevL size={16} /><span>Főoldal</span></Link>
        {user && !DEMO && (
          <div className="user">
            <Avatar name={user.name} url={user.avatar} />
            <button type="button" className="btn ghost" onClick={() => supabase.auth.signOut()} aria-label="Kilépés"><Logout size={18} /></button>
          </div>
        )}
      </div>
    </header>
  );

  if (!checked) return <>{header}<main className="wrap eg" /></>;
  if (!user) return (
    <>{header}
      <main className="wrap eg">
        <section className="eg-gate glass">
          <Chat size={30} />
          <h1>Meccsidőpont-egyeztetés</h1>
          <p>Itt beszélik meg a csapatkapitányok a szervezőkkel a meccsek időpontját. Lépj be a Discord-fiókoddal.</p>
          <button type="button" className="btn" onClick={() => signIn('/egyeztetes/')}><Login size={18} />Belépés Discorddal</button>
        </section>
      </main>
    </>
  );

  const pushCard = (
    <div className="eg-push">
      <Bell size={18} />
      {push === 'on' && <span>Értesítések bekapcsolva ezen az eszközön.</span>}
      {push === 'off' && <span>Kapj értesítést, ha új üzenet vagy javaslat jön.</span>}
      {push === 'denied' && <span>Az értesítéseket a böngésző letiltotta. A webhely beállításaiban engedélyezheted.</span>}
      {push === 'unsupported' && (isIOS() && !isStandalone()
        ? <span>iPhone-on: Safariban <b>Megosztás → Hozzáadás a főképernyőhöz</b>, majd onnan nyisd meg, és itt kapcsold be az értesítéseket.</span>
        : <span>Ez a böngésző nem támogatja az értesítéseket.</span>)}
      {(push === 'on' || push === 'off') && <button type="button" className="btn ghost sm" onClick={notifToggle}>{push === 'on' ? 'Kikapcsolás' : 'Bekapcsolás'}</button>}
    </div>
  );

  const listView = (
    <aside className={`eg-list${cur ? ' hide-m' : ''}`}>
      <div className="eg-lh"><h1>Egyeztetés</h1><span>{admin ? 'Szervező' : 'Csapatkapitány'}</span></div>
      {pushCard}
      {list === null && <div className="eg-empty">Betöltés…</div>}
      {list && list.length === 0 && <div className="eg-empty">Nincs olyan közelgő meccs, ahol kapitány vagy. Ha szerinted ez hiba, írj ticketet.</div>}
      <ul>
        {(list || []).map((m) => (
          <li key={m.id}>
            <button type="button" className={`eg-it${m.id === cur ? ' on' : ''}`} onClick={() => open(m.id)}>
              <span className="eg-vs"><TeamBadge name={m.team1} side={1} size="sm" /><TeamBadge name={m.team2} side={2} size="sm" /></span>
              <span className="eg-it-t">
                <b>{m.team1} – {m.team2}</b>
                <small>{m.game === 'cs2' ? 'CS2' : 'LoL'} · {fmtWhen(m.kickoff)}</small>
                {m.pending ? <em className={`eg-pend ${m.pending}`}>{PENDING[m.pending]}</em> : m.last_body ? <small className="eg-last">{m.last_body}</small> : null}
              </span>
              {m.unread > 0 && <span className="eg-un">{m.unread}</span>}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );

  const mySide = match?.side ?? null;
  const thread = match && (
    <section className="eg-th glass">
      <div className="eg-thh">
        <button type="button" className="btn ghost sm ic eg-back" onClick={back} aria-label="Vissza a listához"><ChevL size={18} /></button>
        <div className="eg-thh-t">
          <b><span className="t1">{match.team1}</span> <i>vs</i> <span className="t2">{match.team2}</span></b>
          <small><Cal size={14} /> {fmtWhen(match.kickoff, { year: 'numeric' })} · {match.round}</small>
        </div>
        {(mySide || admin) && !prop && <button type="button" className="btn sm" onClick={newProp} disabled={busy}><Cal size={16} /><span>Új időpont</span></button>}
      </div>

      <div className="eg-msgs" aria-live="polite">
        {msgs.length === 0 && <div className="eg-empty">Még nincs üzenet. Írjatok, vagy javasoljatok új időpontot.</div>}
        {msgs.map((x) => {
          if (x.kind === 'system') return <div key={x.id} className="eg-sys"><b>{x.author_name}</b> {x.body} <time>{fmtAgo(x.created_at)}</time></div>;
          const cls = `eg-m ${x.is_me ? 'me' : ''} ${x.is_admin && !x.side ? 'adm' : sideClass(x.side)}`;
          return (
            <div key={x.id} className={cls}>
              <div className="eg-mh">
                <b>{x.author_name}</b>
                {x.is_admin && <span className="eg-tag adm"><Shield size={12} />szervező</span>}
                {x.side && <span className={`eg-tag ${sideClass(x.side)}`}>{x.side === 1 ? match.team1 : match.team2}</span>}
                <time>{fmtAgo(x.created_at)}</time>
                {admin && !x.deleted && <button type="button" className="eg-del" title="Törlés" onClick={() => run(() => removeMsg(x.id))}><Trash size={14} /></button>}
              </div>
              {x.deleted ? <p className="eg-gone">Az üzenetet a szervezők törölték.</p> : x.kind === 'proposal' ? (
                <div className={`eg-prop ${x.status}`}>
                  <div className="eg-prop-h"><Cal size={16} /><b>Időpont-javaslat</b><span>{STATUS[x.status]}</span></div>
                  {x.body && <p>{x.body}</p>}
                  <ul>
                    {(x.slots || []).map((s) => {
                      const chosen = x.accepted_slot && new Date(x.accepted_slot).getTime() === new Date(s).getTime();
                      const canPick = x.status === 'nyitott' && mySide && mySide !== x.side;
                      return (
                        <li key={s} className={chosen ? 'ch' : ''}>
                          <span>{fmtWhen(s)}</span>
                          {canPick && <button type="button" className="btn sm green" disabled={busy} onClick={() => run(() => answer(x.id, s))}><Check size={16} />Ez jó</button>}
                          {admin && (x.status === 'nyitott' || (x.status === 'elfogadva' && chosen)) && (
                            <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => approve(x.id, s))}><Shield size={15} />Jóváhagyom</button>
                          )}
                          {chosen && x.status === 'jovahagyva' && <em>végleges</em>}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="eg-prop-f">
                    {x.status === 'nyitott' && mySide && mySide !== x.side && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(() => answer(x.id, null))}>Egyik sem jó</button>}
                    {['nyitott', 'elfogadva'].includes(x.status) && (mySide === x.side || admin) && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => run(() => withdraw(x.id))}>Visszavonás</button>}
                  </div>
                </div>
              ) : <p>{x.body}</p>}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {prop && (
        <form className="eg-pf" onSubmit={submitProp}>
          <div className="eg-pf-h"><b>Új időpont javaslása</b><span>Legfeljebb 3 időpont. A másik csapat kapitánya választ egyet, utána a szervezők jóváhagyják.</span></div>
          {prop.rows.map((r, i) => (
            <div key={i} className="eg-pf-r">
              <input type="date" min={todayLocal()} value={r.day} onChange={(e) => setRow(i, { day: e.target.value })} aria-label={`${i + 1}. nap`} />
              <select value={r.time} onChange={(e) => setRow(i, { time: e.target.value })} aria-label={`${i + 1}. kezdés`}>
                {TIMES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <span className={`eg-pf-s ${!r.day ? '' : r.err ? 'bad' : r.err === null ? 'ok' : ''}`}>{!r.day ? 'Válassz napot' : r.err === undefined ? 'Ellenőrzés…' : r.err ? r.err : 'Szabad'}</span>
              {prop.rows.length > 1 && <button type="button" className="eg-x" onClick={() => setProp((p) => ({ ...p, rows: p.rows.filter((_, j) => j !== i) }))} aria-label="Időpont törlése">×</button>}
            </div>
          ))}
          {prop.rows.length < 3 && <button type="button" className="eg-add" onClick={() => setProp((p) => ({ ...p, rows: [...p.rows, { day: '', time: '18:00', err: null }] }))}>+ még egy időpont</button>}
          <input className="eg-note" placeholder="Megjegyzés (nem kötelező)" maxLength={500} value={prop.note} onChange={(e) => setProp((p) => ({ ...p, note: e.target.value }))} />
          <div className="eg-pf-f">
            <button type="button" className="btn ghost sm" onClick={() => setProp(null)}>Mégse</button>
            <button type="submit" className="btn sm" disabled={!propOk || busy}>Javaslat elküldése</button>
          </div>
        </form>
      )}

      {err && <div className="eg-err" role="alert">{err}</div>}

      <form className="eg-comp" onSubmit={onSend}>
        <textarea rows={1} maxLength={1000} placeholder="Üzenet…" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(e); } }} />
        <button type="submit" className="btn sm ic" disabled={!text.trim() || busy} aria-label="Küldés"><Send size={18} /></button>
      </form>
    </section>
  );

  return (
    <>
      {header}
      <main className={`wrap eg${cur ? ' has-cur' : ''}`}>
        {DEMO && <div className="eg-demo">Demó mód – kitalált adatok.</div>}
        <div className="eg-grid">
          {listView}
          {thread || <section className="eg-th eg-none glass hide-m"><Chat size={28} /><p>Válassz egy meccset a listából.</p></section>}
        </div>
      </main>
    </>
  );
}
