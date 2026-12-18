'use client';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase, DEMO, asset, loadPublic, loadMine, saveTip, signIn, isAdmin } from '../lib/supabase';
import { demoMatches, demoStats, demoBoard, demoUser, demoTips } from '../lib/demo';
import MatchCard from '../components/MatchCard';
import { MatchDay, dayTitle, tipResult } from '../components/MatchRow';
import Board, { Avatar, CountUp, rankOf } from '../components/Board';
import Rules from '../components/Rules';
import { Login, Logout, Edit, Users, Chev, Chat, Trophy } from '../components/icons';
import { useReveal } from '../components/FX';
import Glass from '../components/Glass';
import Hero from '../components/Hero';
import Prize from '../components/Prize';
import Ticker from '../components/Ticker';

const TZ = 'Europe/Budapest';
const dayKey = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: TZ });
const dayName = (iso) => new Date(iso).toLocaleDateString('hu-HU', { weekday: 'long', timeZone: TZ });
const dayDate = (iso) => new Date(iso).toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', timeZone: TZ });

function userFrom(session) {
  const u = session?.user;
  if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, '') || 'Tippelő', avatar: m.avatar_url || null };
}

const TABS = [['tippek', 'Tippek'], ['eredmenyek', 'Eredmények'], ['ranglista', 'Ranglista'], ['szabalyok', 'Szabályok']];

export default function Page() {
  const [matches, setMatches] = useState([]);
  const [stats, setStats] = useState({});
  const [board, setBoard] = useState([]);
  const [tips, setTips] = useState({});
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('tippek');
  const [game, setGame] = useState('all');
  const [now, setNow] = useState(() => Date.now());
  const [toasts, setToasts] = useState([]);
  const [ready, setReady] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [egy, setEgy] = useState(null);           // { n: meccsek száma, unread } – csak kapitányoknak és szervezőknek
  const loadEgy = useCallback(async () => {
    const { data, error } = await supabase.rpc('egy_my_matches');
    if (error || !data) { setEgy(null); return; }
    setEgy({ n: data.length, unread: data.reduce((s, m) => s + (m.unread || 0), 0) });
  }, []);

  const toast = useCallback((text, err = false) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, err }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const refreshPublic = useCallback(async () => {
    if (DEMO) return;
    try {
      const d = await loadPublic();
      setMatches(d.matches);
      setStats(Object.fromEntries(d.stats.map((s) => [s.match_id, s])));
      setBoard(d.board);
    } catch (e) { toast('Nem sikerült betölteni az adatokat. Próbáld újra később.', true); }
    setReady(true);
  }, [toast]);

  const refreshMine = useCallback(async () => {
    if (DEMO || !supabase) return;
    const d = await loadMine();
    setTips(Object.fromEntries(d.tips.map((t) => [t.match_id, t])));
  }, []);

  useEffect(() => {
    if (DEMO) {
      setMatches(demoMatches); setStats(Object.fromEntries(demoStats.map((s) => [s.match_id, s])));
      setBoard(demoBoard); setUser(demoUser); setTips(Object.fromEntries(demoTips.map((t) => [t.match_id, t])));
      setReady(true);
      return;
    }
    refreshPublic();
    supabase.auth.getSession().then(({ data }) => { const u = userFrom(data.session); setUser(u); if (u) { refreshMine(); isAdmin().then(setAdmin); loadEgy(); } });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      const u = userFrom(session); setUser(u);
      if (u) { refreshMine(); isAdmin().then(setAdmin); loadEgy(); } else { setTips({}); setAdmin(false); setEgy(null); }
    });
    const iv = setInterval(refreshPublic, 60000);
    const vis = () => document.visibilityState === 'visible' && refreshPublic();
    document.addEventListener('visibilitychange', vis);
    return () => { sub.subscription.unsubscribe(); clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, [refreshPublic, refreshMine]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const onPick = useCallback(async (matchId, pick, series) => {
    if (admin) { toast('Szervezőként nem tippelsz, így az eredmények beírása tisztességes marad.', true); return; }
    const m = matches.find((x) => x.id === matchId);
    const prev = tips[matchId];
    const next = { match_id: matchId, pick, series: series === undefined ? prev?.series ?? null : series };
    if (prev?.pick !== pick && series === null) next.series = null;
    setTips((t) => ({ ...t, [matchId]: next }));
    if (DEMO) { toast(`Tipp mentve: ${pick === 1 ? m.team1 : m.team2}${next.series ? ` (${next.series})` : ''}`); return; }
    const err = await saveTip(matchId, pick, next.series);
    if (err) {
      setTips((t) => { const c = { ...t }; if (prev) c[matchId] = prev; else delete c[matchId]; return c; });
      toast(/row-level security|violates/i.test(err.message) ? 'Erre a meccsre már nem lehet tippelni.' : 'Nem sikerült menteni a tippet. Próbáld újra!', true);
      refreshPublic();
    } else {
      toast(`Tipp mentve: ${pick === 1 ? m.team1 : m.team2}${next.series ? ` (${next.series})` : ''}`);
    }
  }, [matches, tips, toast, refreshPublic, admin]);

  const needLogin = useCallback(() => toast('A tippeléshez lépj be a Discord-fiókoddal!', true), [toast]);
  const login = async () => { if (DEMO) return toast('Demó mód: a belépéshez állítsd be a Supabase-t (lásd OLVASSEL).', true); const { error } = await signIn(); if (error) toast('A belépés nem sikerült.', true); };
  const [avBad, setAvBad] = useState(false);
  const logout = async () => { if (!DEMO) await supabase.auth.signOut(); };

  const shown = matches.filter((m) => game === 'all' || m.game === game);
  const upcoming = shown.filter((m) => !(m.winner === 1 || m.winner === 2));
  const past = shown.filter((m) => m.winner === 1 || m.winner === 2).reverse();
  const pastDays = (() => {
    const g = new Map();
    for (const m of past) { const k = dayKey(m.kickoff); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
    return [...g.values()];
  })();
  const results = matches.filter((m) => m.winner === 1 || m.winner === 2).map((m) => tipResult(m, tips[m.id])).filter(Boolean);
  const hits = results.filter((r) => r.ok).length;
  const days = useMemo(() => {
    const g = new Map();
    for (const m of upcoming) { const k = dayKey(m.kickoff); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
    return [...g.values()];
  }, [upcoming]);

  const me = rankOf(board, user?.id);
  const ticker = matches.filter((m) => !(m.winner === 1 || m.winner === 2) && new Date(m.kickoff).getTime() > now - 3 * 3600000);
  useReveal([tab, game, matches.length, ready]);
  const myTips = Object.keys(tips).length;

  // fül-jelző
  const tabRefs = useRef({}); const [ind, setInd] = useState({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const el = tabRefs.current[tab]; if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth });
  }, [tab, ready]);

  // a lebegő fejléc csak görgetés után kap üveghátteret
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const f = () => setStuck(window.scrollY > 8);
    f(); addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, []);

  let n = 0;
  return (
    <>
      <Glass as="header" refract className={`top float${stuck ? ' stuck' : ''}`}>
        <div className="row">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Tippverseny</b></div>
          <div className="sp" />
          <Link href="/bajnoksag/" className="btn ghost sm scrim-link bj-link"><Trophy size={16} /><span>Bajnokság</span></Link>
          <Link href="/scrim/" className="btn ghost sm scrim-link"><Users size={16} /><span>Scrimek</span></Link>
          {egy && egy.n > 0 && <Link href="/egyeztetes/" className="btn ghost sm scrim-link egy-link" aria-label={`Egyeztetés${egy.unread ? `, ${egy.unread} olvasatlan` : ''}`}><Chat size={16} /><span>Egyeztetés</span>{egy.unread > 0 && <i className="egy-un">{egy.unread}</i>}</Link>}
          {admin && <Link href="/admin/" className="btn ghost sm adm-link"><Edit size={16} /><span>Szervezés</span></Link>}
          {user ? (
            <div className="user">
              <Avatar name={user.name} url={user.avatar} onBroken={() => setAvBad(true)} />
              <span className="u-n">{user.name}</span>
              {avBad && <button type="button" className="btn ghost sm" onClick={login} title="Új Discord-profilképed betöltése">Kép frissítése</button>}
              <button type="button" className="btn ghost sm ic" onClick={logout} aria-label="Kilépés"><Logout size={18} /></button>
            </div>
          ) : (
            <button type="button" className="btn sm" onClick={login}><Login size={17} /><span>Belépés<span className="hide-s"> Discorddal</span></span></button>
          )}
        </div>
      </Glass>

      <Hero matches={matches} tips={tips} stats={stats} user={user} now={now} ready={ready} onPick={onPick} onNeedLogin={needLogin} />

      <main className="wrap" id="tartalom">
        {DEMO && <div className="demo">Demó mód – kitalált adatok. A Supabase beállítása után itt az igazi meccsek és tippek látszanak.</div>}

        <section className="intro">
          <div className="intro-l rv">
            <div className="kick">CS2 · LEAGUE OF LEGENDS</div>
            <h1>Mechwart <span className="hl">Tippverseny</span></h1>
            <p>Tippelj a Mechwart Esport Bajnokság meccseire, gyűjtsd a pontokat, és legyél te a szezon <b>Tippkirálya</b>!</p>
            {user && admin ? (
              <div className="org">
                <b>Szervezőként nem tippelsz</b>
                <span>Te írod be az eredményeket, ezért a fiókod nem vesz részt a tippversenyben, és a ranglistán sem szerepel.</span>
                <Link href="/admin/" className="btn sm"><Edit size={16} /> Szervezői felület</Link>
              </div>
            ) : user ? (
              <div className="stats">
                <div className="stat glass"><b><CountUp value={me?.points ?? 0} /></b><span>Pontod</span></div>
                <div className="stat glass"><b>{me ? `${me.rank}.` : '–'}</b><span>Helyezés</span></div>
                <div className="stat glass"><b><CountUp value={myTips} /></b><span>Tipped</span></div>
              </div>
            ) : (
              <div className="cta">
                <button type="button" className="btn big" onClick={login}><Login size={20} /> Belépés Discorddal</button>
                <span>Egy kattintás – csak a nevedet és a profilképedet látjuk. A belépéssel elfogadod a <Link href="/aszf/">részvételi szabályzatot és az adatkezelést</Link>.</span>
              </div>
            )}
          </div>
          <Prize />
        </section>

        <Link href="/scrim/" className="scrim-cta glass rv">
          <span className="scrim-cta-ic"><Users size={22} /></span>
          <span className="scrim-cta-t">
            <small>ÚJ · CS2 CSAPATOKNAK</small>
            <b>Scrimeljetek a bajnoki szerveren</b>
            <span>Hétfőtől csütörtökig, 18:00 és 20:00 – foglaljatok időpontot, a szerver magától betölti a meccset.</span>
          </span>
          <span className="btn sm scrim-cta-b">Időpontfoglalás <Chev size={16} /></span>
        </Link>

        <Ticker matches={ticker} />

        <Glass as="nav" refract depth={10} className="tabs float" role="tablist" aria-label="Oldalak">
          {TABS.map(([k, l]) => (
            <button key={k} ref={(el) => (tabRefs.current[k] = el)} type="button" role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
          <span className="ind" style={{ left: ind.left, width: ind.width }} />
        </Glass>

        {tab === 'tippek' && (
          <section key="tippek" className="pane">
            <div className="chips" role="group" aria-label="Szűrés játék szerint">
              {[['all', 'Mind'], ['cs2', 'CS2'], ['lol', 'LoL']].map(([k, l]) => (
                <button key={k} type="button" className="chip" aria-pressed={game === k} onClick={() => setGame(k)}>{l}</button>
              ))}
            </div>
            {ready && days.length === 0 && <div className="empty">Most nincs nyitott meccs. A következő kör párosítása hamarosan érkezik!</div>}
            {days.map((list) => (
              <div className="day" key={dayKey(list[0].kickoff) + game}>
                <div className="dh rv"><h2>{dayName(list[0].kickoff)}</h2><span>{dayDate(list[0].kickoff)}</span></div>
                <div className="grid">
                  {list.map((m) => (
                    <MatchCard key={m.id} i={n++} m={m} tip={tips[m.id]} stat={stats[m.id]} user={user} now={now} onPick={onPick} onNeedLogin={needLogin} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
        {tab === 'eredmenyek' && (
          <section key="eredmenyek" className="pane">
            <div className="chips" role="group" aria-label="Szűrés játék szerint">
              {[['all', 'Mind'], ['cs2', 'CS2'], ['lol', 'LoL']].map(([k, l]) => (
                <button key={k} type="button" className="chip" aria-pressed={game === k} onClick={() => setGame(k)}>{l}</button>
              ))}
            </div>
            {user && !admin && results.length > 0 && <p className="sum"><b>{hits}</b> találat <b>{results.length}</b> tippből</p>}
            {ready && pastDays.length === 0 && <div className="empty">Még nincs lejátszott meccs.</div>}
            {pastDays.map((list) => (
              <MatchDay key={dayKey(list[0].kickoff) + game} result list={list} title={dayTitle(list[0].kickoff)} tips={tips} stats={stats} user={user} now={now} onPick={onPick} onNeedLogin={needLogin} />
            ))}
          </section>
        )}
        {tab === 'ranglista' && <div key="rl" className="pane"><Board board={board} me={user?.id} /></div>}
        {tab === 'szabalyok' && <div key="sz" className="pane"><Rules /><p className="rules-more">A teljes részvételi szabályzat és az adatkezelési tájékoztató: <Link href="/aszf/">ÁSZF és adatkezelés →</Link></p></div>}

        <footer className="footer">
          <a className="flogo" href="https://deac.hu/egyeb-szakosztalyok/deac-esport/" target="_blank" rel="noreferrer" title="DEAC E-sport"><img src={asset('/logok/deac.png')} alt="DEAC E-sport" /></a>
          <a className="flogo" href="https://unideb.hu/" target="_blank" rel="noreferrer" title="Debreceni Egyetem"><img src={asset('/logok/de.png')} alt="Debreceni Egyetem" /></a>
          <a className="flogo" href="https://www.dszcmechwart.hu/" target="_blank" rel="noreferrer" title="Debreceni SZC Mechwart András Gépipari és Informatikai Technikum"><img src={asset('/logok/gepipari.png')} alt="Debreceni SZC Mechwart András Gépipari és Informatikai Technikum" /></a>
          <span className="sp" />
          <span>Mechwart Esport Bajnokság · <a href="https://www.twitch.tv/mechwartesport" target="_blank" rel="noreferrer">twitch.tv/mechwartesport</a> · <a href="https://discord.gg/FYTkSyappx" target="_blank" rel="noreferrer">Discord</a> · <Link href="/bajnoksag/">Bajnokság</Link> · <Link href="/scrim/">Scrimek</Link> · <Link href="/aszf/">ÁSZF és adatkezelés</Link></span>
        </footer>
      </main>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast${t.err ? ' err' : ''}`}>{t.text}</div>)}
      </div>
    </>
  );
}
