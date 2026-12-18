'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DEMO } from '../../lib/supabase';
import { loadAll, swiss, lolGroups, boards, roundOf } from '../../lib/bajnoksag';
import TeamBadge from '../../components/TeamBadge';
import { ChevL, Trophy, Chart, Cal } from '../../components/icons';

const TZ = 'Europe/Budapest';
const when = (d) => new Date(d).toLocaleString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : '–');
const f0 = (n) => (Number.isFinite(n) ? Math.round(n) : '–');
const done = (m) => m.winner === 1 || m.winner === 2;
const TABS = [['cs2', 'CS2 · Svájci'], ['lol', 'LoL · Csoportok'], ['stat', 'Statisztika']];
const rc = (r) => (r >= 1.15 ? 'hi' : r >= 0.95 ? '' : 'lo');

function MatchCard({ m, has, onOpen }) {
  const d = done(m);
  const live = !d && new Date(m.kickoff) < Date.now() && Date.now() - new Date(m.kickoff) < 3 * 3600000;
  const row = (side) => {
    const t = side === 1 ? m.team1 : m.team2, s = side === 1 ? m.score1 : m.score2;
    const st = !d ? '' : m.winner === side ? 'w' : 'l';
    return (
      <div className={`bk-t ${st}`}>
        <TeamBadge name={t} side={side} size="sm" />
        <span className="bk-n">{t}</span>
        {d && <b className="bk-s">{s ?? ''}</b>}
      </div>
    );
  };
  const Tag = has ? 'button' : 'div';
  return (
    <Tag type={has ? 'button' : undefined} className={`bk-m${has ? ' click' : ''}${live ? ' live' : ''}`} onClick={has ? () => onOpen(m.id) : undefined}>
      {row(1)}{row(2)}
      <div className="bk-f">
        {d ? <span>{has ? 'Statisztika →' : 'Lejátszva'}</span> : live ? <span className="lv">Élő / folyamatban</span> : <span><Cal size={12} /> {when(m.kickoff)}</span>}
      </div>
    </Tag>
  );
}

function Board({ id, matches, per, onClose }) {
  const m = matches.find((x) => x.id === id);
  const b = per.get(id);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  if (!m || !b) return null;
  const sides = [1, 2].map((s) => ({ s, team: s === 1 ? m.team1 : m.team2, rows: b.rows.filter((r) => r.side === s).sort((x, y) => y.rating - x.rating) }));
  return (
    <div className="bk-ov" onClick={onClose} role="presentation">
      <section className="bk-dlg glass" role="dialog" aria-modal="true" aria-label={`${m.team1} – ${m.team2} statisztika`} onClick={(e) => e.stopPropagation()}>
        <header className="bk-dh">
          <div>
            <small>{m.round} · {when(m.kickoff)} · {b.rounds} kör</small>
            <h2><span className={m.winner === 1 ? 'w' : ''}>{m.team1}</span> <b>{m.score1 ?? '–'} : {m.score2 ?? '–'}</b> <span className={m.winner === 2 ? 'w' : ''}>{m.team2}</span></h2>
          </div>
          <button type="button" className="btn ghost sm" onClick={onClose}>Bezárás</button>
        </header>
        {sides.map(({ s, team, rows }) => (
          <div key={s} className={`bk-sb s${s}`}>
            <h3><TeamBadge name={team} side={s} size="sm" />{team}</h3>
            <div className="tbl-x">
              <table className="bjt">
                <thead><tr><th className="l">Játékos</th><th>Rating</th><th>K</th><th>D</th><th>A</th><th>+/−</th><th>ADR</th><th>HS%</th><th>Nyitó</th><th>Multi</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.steamid}>
                      <td className="l b">{r.name}</td>
                      <td className={`rt ${rc(r.rating)}`}>{f2(r.rating)}</td>
                      <td>{r.kills}</td><td>{r.deaths}</td><td>{r.assists}</td>
                      <td className={r.kills - r.deaths > 0 ? 'pos' : r.kills - r.deaths < 0 ? 'neg' : ''}>{r.kills - r.deaths > 0 ? '+' : ''}{r.kills - r.deaths}</td>
                      <td>{f0(r.adr)}</td><td>{f0(r.hsp)}%</td><td>{r.entry_wins}/{r.entry_count}</td>
                      <td className="l sm">{[r.k5 && `5k×${r.k5}`, r.k4 && `4k×${r.k4}`, r.k3 && `3k×${r.k3}`].filter(Boolean).join(' ') || '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        <p className="bk-note">Rating = HLTV Rating 1.0 (1.00 az átlag). ADR = sebzés körönként. Nyitó = megnyert / összes nyitópárbaj.</p>
      </section>
    </div>
  );
}

const COLS = [
  ['rating', 'Rating', (p) => f2(p.rating)], ['maps', 'Meccs', (p) => p.maps], ['kills', 'K', (p) => p.kills], ['deaths', 'D', (p) => p.deaths],
  ['kd', 'K/D', (p) => f2(p.kd)], ['adr', 'ADR', (p) => f0(p.adr)], ['hsp', 'HS%', (p) => `${f0(p.hsp)}%`],
  ['entry_wins', 'Nyitó', (p) => `${p.entry_wins}/${p.entry_count}`], ['clutch', 'Clutch', (p) => p.clutch], ['multi', '3k+', (p) => p.multi],
];

export default function Bajnoksag() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState('cs2');
  const [open, setOpen] = useState(null);
  const [sort, setSort] = useState('rating');
  const [minMaps, setMinMaps] = useState(2);
  const [team, setTeam] = useState('');

  useEffect(() => {
    (async () => {
      try {
        if (DEMO) { const d = await import('../../lib/demoBajnoksag'); setData({ matches: d.demoMatches, stats: d.demoStats }); }
        else setData(await loadAll());
      } catch (e) { setErr(e.message || 'Nem sikerült betölteni.'); }
    })();
    const read = () => { const h = window.location.hash.slice(1); if (TABS.some(([k]) => k === h)) setTab(h); };
    read(); window.addEventListener('hashchange', read); return () => window.removeEventListener('hashchange', read);
  }, []);

  const sw = useMemo(() => (data ? swiss(data.matches) : null), [data]);
  const lol = useMemo(() => (data ? lolGroups(data.matches) : []), [data]);
  const bd = useMemo(() => (data ? boards(data.matches, data.stats) : { per: new Map(), players: [] }), [data]);
  const teams = useMemo(() => [...new Set(bd.players.map((p) => p.team))].sort((a, b) => a.localeCompare(b, 'hu')), [bd]);
  const players = useMemo(() => bd.players.filter((p) => p.maps >= minMaps && (!team || p.team === team))
    .sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0) || b.rating - a.rating), [bd, minMaps, team, sort]);
  const leaders = useMemo(() => {
    const pool = bd.players.filter((p) => p.maps >= 2);
    const top = (k, fmt) => [...pool].sort((a, b) => b[k] - a[k]).slice(0, 5).map((p) => ({ p, v: fmt(p) }));
    return [
      ['Rating', 'átlagos HLTV 1.0', top('rating', (p) => f2(p.rating))],
      ['ADR', 'sebzés körönként', top('adr', (p) => f0(p.adr))],
      ['K/D', 'kill / halál', top('kd', (p) => f2(p.kd))],
      ['Nyitópárbaj', 'megnyert első párbajok', top('entry_wins', (p) => `${p.entry_wins}/${p.entry_count}`)],
      ['Headshot', 'HS-arány', top('hsp', (p) => `${f0(p.hsp)}%`)],
      ['Clutch', 'megnyert 1v1 és 1v2', top('clutch', (p) => p.clutch)],
    ];
  }, [bd]);

  const go = (k) => { setTab(k); history.replaceState(null, '', `#${k}`); };
  const played = data ? data.matches.filter((m) => m.game === 'cs2' && done(m)).length : 0;

  return (
    <>
      <header className="top">
        <div className="row">
          <Link href="/" className="home-link" aria-label="Vissza a főoldalra">
            <div className="mark" />
            <div className="brand"><small>MECHWART</small><b>Bajnokság</b></div>
          </Link>
          <div className="sp" />
          <Link href="/" className="btn ghost sm back-home"><ChevL size={16} /><span>Főoldal</span></Link>
        </div>
      </header>

      <main className="wrap bj">
        <section className="bj-hero">
          <div>
            <span className="kick">CS2 · LEAGUE OF LEGENDS</span>
            <h1>Bajnokság</h1>
            <p>Az ágrajz, a tabella és minden lejátszott meccs statisztikája egy helyen.</p>
          </div>
          {sw && (
            <div className="bj-kpi">
              <div><b>{sw.table.length}</b><span>CS2-csapat</span></div>
              <div><b>{played}</b><span>lejátszott meccs</span></div>
              <div><b>{bd.players.length}</b><span>játékos statisztikával</span></div>
            </div>
          )}
        </section>

        <nav className="bj-tabs" role="tablist">
          {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>{l}</button>)}
        </nav>

        {err && <div className="eg-err">{err}</div>}
        {!data && !err && <div className="eg-empty">Betöltés…</div>}

        {data && tab === 'cs2' && (
          <>
            <h2 className="bj-h"><Trophy size={20} />Svájci ágrajz</h2>
            <div className="bk-scroll">
              <div className="bk">
                {sw.rounds.map((r) => (
                  <div key={r.n} className="bk-col">
                    <div className="bk-ch">{r.n}. kör</div>
                    {r.pools.map((p) => (
                      <div key={p.rec} className={`bk-pool w${Math.min(p.w, 3)} l${Math.min(p.l, 3)}`}>
                        <div className="bk-ph"><b>{p.rec}</b><span>{p.matches.length} meccs</span></div>
                        {p.matches.map((m) => <MatchCard key={m.id} m={m} has={bd.per.has(m.id)} onOpen={setOpen} />)}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            <h2 className="bj-h"><Chart size={20} />Tabella</h2>
            <div className="tbl-x glass bj-card">
              <table className="bjt tab">
                <thead><tr><th>#</th><th className="l">Csapat</th><th>Mérleg</th><th title="Az ellenfelek győzelmeinek összege">Buchholz</th><th title="Megnyert és elvesztett körök különbsége">Körkül.</th><th className="l">Forma</th></tr></thead>
                <tbody>
                  {sw.table.map((t, i) => (
                    <tr key={t.team}>
                      <td className="muted">{i + 1}</td>
                      <td className="l"><span className="tm"><TeamBadge name={t.team} side={1} size="sm" />{t.team}</span></td>
                      <td className="b">{t.w}–{t.l}</td>
                      <td>{t.bh}</td>
                      <td className={t.rd > 0 ? 'pos' : t.rd < 0 ? 'neg' : ''}>{t.rd > 0 ? '+' : ''}{t.rd}</td>
                      <td className="l"><span className="frm">{t.form.map((f) => <i key={f.r} className={f.res === 'W' ? 'w' : f.res === 'L' ? 'l' : 'p'} title={`${f.r}. kör: ${f.m.team1} – ${f.m.team2}`}>{f.res === 'W' ? 'GY' : f.res === 'L' ? 'V' : '·'}</i>)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="bk-note">Sorrend: győzelmek, vereségek, majd Buchholz és körkülönbség. GY = győzelem, V = vereség, · = még nem játszották.</p>
          </>
        )}

        {data && tab === 'lol' && (
          <div className="bj-lol">
            {lol.length === 0 && <div className="eg-empty">Még nincs LoL-csoportmeccs.</div>}
            {lol.map((g) => (
              <section key={g.name} className="glass bj-card">
                <h2 className="bj-h in">{g.name}</h2>
                <div className="tbl-x">
                  <table className="bjt tab">
                    <thead><tr><th>#</th><th className="l">Csapat</th><th>Meccs</th><th>Mérleg</th><th title="Kill-különbség">Killkül.</th></tr></thead>
                    <tbody>
                      {g.table.map((t, i) => (
                        <tr key={t.team}><td className="muted">{i + 1}</td><td className="l"><span className="tm"><TeamBadge name={t.team} side={2} size="sm" />{t.team}</span></td><td>{t.p}</td><td className="b">{t.w}–{t.l}</td><td className={t.kd > 0 ? 'pos' : t.kd < 0 ? 'neg' : ''}>{t.kd > 0 ? '+' : ''}{t.kd}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="bj-ml">
                  {g.matches.map((m) => (
                    <li key={m.id}>
                      <span className={m.winner === 1 ? 'w' : ''}>{m.team1}</span>
                      <b>{done(m) ? `${m.score1} : ${m.score2}` : when(m.kickoff)}</b>
                      <span className={m.winner === 2 ? 'w' : ''}>{m.team2}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {data && tab === 'stat' && (
          <>
            {bd.players.length === 0 ? <div className="eg-empty">Még nincs feltöltött statisztika.</div> : (
              <>
                <h2 className="bj-h"><Trophy size={20} />Toplisták <small>legalább 2 lejátszott meccs</small></h2>
                <div className="bj-lead">
                  {leaders.map(([t, s, list]) => (
                    <section key={t} className="glass bj-lc">
                      <h3>{t}<small>{s}</small></h3>
                      <ol>{list.map(({ p, v }, i) => <li key={p.steamid}><span className="n">{i + 1}</span><span className="pl"><b>{p.name}</b><small>{p.team}</small></span><b className="v">{v}</b></li>)}</ol>
                    </section>
                  ))}
                </div>

                <h2 className="bj-h"><Chart size={20} />Összes játékos</h2>
                <div className="bj-filt">
                  <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Csapat"><option value="">Minden csapat</option>{teams.map((t) => <option key={t}>{t}</option>)}</select>
                  <label><input type="checkbox" checked={minMaps >= 2} onChange={(e) => setMinMaps(e.target.checked ? 2 : 1)} /> csak legalább 2 meccs</label>
                  <span className="muted">{players.length} játékos · oszlopfejre kattintva rendez</span>
                </div>
                <div className="tbl-x glass bj-card">
                  <table className="bjt">
                    <thead><tr><th>#</th><th className="l">Játékos</th><th className="l">Csapat</th>{COLS.map(([k, l]) => <th key={k}><button type="button" className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button></th>)}</tr></thead>
                    <tbody>
                      {players.map((p, i) => (
                        <tr key={p.steamid}><td className="muted">{i + 1}</td><td className="l b">{p.name}</td><td className="l muted">{p.team}</td>
                          {COLS.map(([k, , fmt]) => <td key={k} className={k === 'rating' ? `rt ${rc(p.rating)}` : ''}>{fmt(p)}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="bk-note">Rating = HLTV Rating 1.0 (1.00 az átlag), a lejátszott körökkel súlyozva. A meccsek statisztikáit a szervezők töltik fel a MatchZy adataiból.</p>
              </>
            )}
          </>
        )}
      </main>
      {open && <Board id={open} matches={data.matches} per={bd.per} onClose={() => setOpen(null)} />}
    </>
  );
}
