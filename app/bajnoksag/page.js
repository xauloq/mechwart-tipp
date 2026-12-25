'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DEMO } from '../../lib/supabase';
import { loadAll, swiss, lolGroups, boards, swissBracket, swissExits, playoffOf } from '../../lib/bajnoksag';
import { SwissBracket, PlayoffBracket } from '../../components/Agrajz';
import TeamBadge from '../../components/TeamBadge';
import { Trophy, Chart } from '../../components/icons';

const TZ = 'Europe/Budapest';
const when = (d) => new Date(d).toLocaleString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : '–');
const f0 = (n) => (Number.isFinite(n) ? Math.round(n) : '–');
const done = (m) => m.winner === 1 || m.winner === 2;
const TABS = [['cs2', 'CS2 · Ágrajz'], ['lol', 'LoL · Csoportok'], ['stat', 'Statisztika']];
const rc = (r) => (r >= 1.15 ? 'hi' : r >= 0.95 ? '' : 'lo');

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

// névelő: „az” magánhangzóval kezdődő név előtt
const nevelo = (t) => (/^[aáeéiíoóöőuúüű]/i.test(t || '') ? 'az' : 'a');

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
    const fresh = () => { if (!DEMO) setTimeout(() => loadAll().then(setData).catch(() => {}), 2500); };
    window.addEventListener('mw-eredmeny', fresh);
    const read = () => { const h = window.location.hash.slice(1); if (TABS.some(([k]) => k === h)) setTab(h); };
    read(); window.addEventListener('hashchange', read);
    return () => { window.removeEventListener('hashchange', read); window.removeEventListener('mw-eredmeny', fresh); };
  }, []);

  const sw = useMemo(() => (data ? swiss(data.matches) : null), [data]);
  const lol = useMemo(() => (data ? lolGroups(data.matches) : []), [data]);
  const br = useMemo(() => (data ? swissBracket(data.matches) : null), [data]);
  // élő példa a Buchholz-magyarázathoz a mostani tabelláról
  const bhEx = useMemo(() => {
    if (!sw) return null;
    const wins = new Map(sw.table.map((t) => [t.team, t.w]));
    const ok = sw.table.filter((t) => !t.dq);
    const t = ok.find((x) => x.form.filter((f) => f.res && f.m).length >= 2);
    if (!t) return null;
    const opps = t.form.filter((f) => f.res && f.m).map((f) => { const o = f.m.team1 === t.team ? f.m.team2 : f.m.team1; return { o, w: wins.get(o) || 0 }; });
    let tie = null;
    for (let i = 0; i + 1 < ok.length; i++) { const a = ok[i], b = ok[i + 1]; if (a.w === b.w && a.l === b.l && a.bh !== b.bh) { tie = { a, b }; break; } }
    return { t, opps, tie };
  }, [sw]);
  const exits = useMemo(() => (br && sw ? swissExits(br, sw.table) : null), [br, sw]);
  const poCs = useMemo(() => (data && exits ? playoffOf(data.matches, 'cs2', exits.top) : null), [data, exits]);
  const lolSeeds = useMemo(() => {
    const A = lol.find((g) => /^A/.test(g.name)), B = lol.find((g) => /^B/.test(g.name));
    const final = !!A && !!B && [...A.matches, ...B.matches].every((m) => m.winner === 1 || m.winner === 2);
    return { seeds: [A?.table[0]?.team, B?.table[0]?.team, A?.table[1]?.team, B?.table[1]?.team], final };
  }, [lol]);
  const poLol = useMemo(() => (data ? playoffOf(data.matches, 'lol', lolSeeds.seeds) : null), [data, lolSeeds]);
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

      <main className="wrap bj">
        <section className="bj-hero">
          <div>
            <span className="kick">CS2 · LEAGUE OF LEGENDS</span>
            <h1>Bajnokság</h1>
            <p>Az ágrajz, a tabella és minden lejátszott meccs statisztikája egy helyen.</p>
          </div>
          {sw && (
            <div className="bj-kpi">
              <div><b>{sw.table.filter((t) => !t.dq).length}</b><span>CS2-csapat</span></div>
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
            <h2 className="bj-h"><Trophy size={20} />Svájci szakasz <small>4 kör, mind Bo1 · a tabella első 4 helye jut a playoffba</small></h2>
            <SwissBracket br={br} exits={exits} table={sw.table} per={bd.per} onOpen={setOpen} />
            <p className="bk-note">Minden kör után az azonos mérlegű csapatok játszanak egymással; ha egy csoportban páratlan a létszám, egy csapat átsorolva a szomszédos mérlegű ellen kap ellenfelet. A lejátszott meccsekre kattintva megnyílik a statisztika.</p>

            <h2 className="bj-h"><Trophy size={20} />Playoff <small>elődöntők Bo3 · döntő Bo5 a LAN-döntőn · 3. helyért Bo3</small></h2>
            <PlayoffBracket po={poCs} seeds={exits.top} labels={['Svájci 1. hely', 'Svájci 2. hely', 'Svájci 3. hely', 'Svájci 4. hely']} final={br.finished}
              per={bd.per} onOpen={setOpen} note={br.finished ? null : 'A párosítás a 4. kör után végleges. Addig a jelenlegi tabella szerinti első négy látszik, halványabban.'} />

            <h2 className="bj-h"><Chart size={20} />Tabella</h2>
            <div className="tbl-x glass bj-card">
              <table className="bjt tab">
                <thead><tr><th>#</th><th className="l">Csapat</th><th>Mérleg</th><th><span className="bhx" tabIndex={0} aria-describedby="bhx-tip">Buchholz<i className="sb-q" aria-hidden="true">?</i>
                  <span className="bhx-tip" role="tooltip" id="bhx-tip">
                    <b>Mi az a Buchholz?</b>
                    <span>Az ellenfeleid győzelmeinek összege. Azonos mérlegnél az áll előrébb, akinek erősebb ellenfelei voltak.</span>
                    <b>Példa</b>
                    <span>Ha a három eddigi ellenfeled 3, 2 és 1 győzelemnél tart, a Buchholzod <span style={{ whiteSpace: 'nowrap' }}>3 + 2 + 1 = 6</span>.</span>
                    <span className="bhx-n">Menet közben is változhat, mert az ellenfeleid tovább játszanak. Részletesen a tabella alatt.</span>
                  </span></span></th><th title="Megnyert és elvesztett körök különbsége">Körkül.</th><th className="l">Forma</th></tr></thead>
                <tbody>
                  {sw.table.map((t, i) => (
                    <tr key={t.team} className={t.dq ? 'dq' : undefined}>
                      <td className="muted">{t.dq ? '–' : i + 1}</td>
                      <td className="l"><span className="tm"><TeamBadge name={t.team} side={1} size="sm" />{t.team}{t.dq && <small className="dq-tag">kizárva</small>}</span></td>
                      <td className="b">{t.w}–{t.l}</td>
                      <td>{t.bh}</td>
                      <td className={t.rd > 0 ? 'pos' : t.rd < 0 ? 'neg' : ''}>{t.rd > 0 ? '+' : ''}{t.rd}</td>
                      <td className="l"><span className="frm">{t.form.map((f) => <i key={f.r} className={f.res === 'W' ? 'w' : f.res === 'L' ? 'l' : 'p'} title={f.bye ? `${f.r}. kör: erőnyerő` : `${f.r}. kör: ${f.m.team1} – ${f.m.team2}`}>{f.res === 'W' ? 'GY' : f.res === 'L' ? 'V' : '·'}</i>)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="bk-note">Sorrend: győzelmek, vereségek, majd Buchholz és körkülönbség. GY = győzelem, V = vereség, · = még nem játszották. Az erőnyerő kör győzelemnek számít. A kizárt csapat eredményei megmaradnak az ellenfelei mérlegében, de nem juthat tovább.</p>

            <h2 className="bj-h" id="buchholz"><Chart size={20} />Így áll össze a sorrend</h2>
            <div className="bhm">
              <section className="glass bhm-c">
                <h3>1. Mérleg</h3>
                <p>Minden körben az azonos mérlegű csapatok játszanak egymással, és két csapat nem kerül össze még egyszer. Elöl az áll, akinek több győzelme van.</p>
                <p className="bhm-s">Négy kör után a 3 vagy 4 győzelmes csapatok jutnak a playoffba.</p>
              </section>
              <section className="glass bhm-c">
                <h3>2. Buchholz</h3>
                <p>Ha két csapat mérlege azonos, a Buchholz dönt: <b>az eddigi ellenfelek győzelmeinek összege.</b> Azt méri, mennyire volt nehéz az út. Aki erősebb csapatokkal játszott, az előrébb áll, akár nyert ellenük, akár kikapott.</p>
                {bhEx && (
                  <div className="bhm-ex">
                    <small>Példa a mostani tabelláról</small>
                    <div className="bhm-row"><b>{bhEx.t.team}</b> ellenfelei:</div>
                    <ul>{bhEx.opps.map((x, k) => <li key={k}><span>{x.o}</span><i>{x.w} gy.</i></li>)}</ul>
                    <div className="bhm-sum">Buchholz: {bhEx.opps.map((x) => x.w).join(' + ')} = <b>{bhEx.opps.reduce((a, x) => a + x.w, 0)}</b></div>
                  </div>
                )}
                {bhEx?.tie && <p className="bhm-s">Ezért áll most {nevelo(bhEx.tie.a.team)} {bhEx.tie.a.team} ({bhEx.tie.a.bh}) {nevelo(bhEx.tie.b.team)} {bhEx.tie.b.team} ({bhEx.tie.b.bh}) előtt, pedig mindkettő {bhEx.tie.a.w}–{bhEx.tie.a.l}.</p>}
                <p className="bhm-s">Menet közben változhat, mert az ellenfelek tovább játszanak, és minden győzelmük feljebb viszi a Buchholzodat.</p>
              </section>
              <section className="glass bhm-c">
                <h3>3. Körkülönbség</h3>
                <p>Ha a Buchholz is egyenlő, a megnyert és elvesztett körök különbsége dönt. Egy 13–3-as győzelem tehát többet ér, mint egy 13–11-es.</p>
                <h3>Erőnyerő</h3>
                <p>Páratlan csapatszámnál a tabella utolsó helyén álló csapat erőnyerő: meccs nélkül kap egy győzelmet. A saját Buchholzába ez a kör nem számít, mert nincs ellenfél, és körkülönbséget sem hoz.</p>
              </section>
            </div>
          </>
        )}

        {data && tab === 'lol' && (
          <>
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
          {lol.length > 0 && (
              <div className="bj-lolpo">
                <h2 className="bj-h"><Trophy size={20} />Playoff <small>csoportonként az első kettő · keresztbe párosítva · elődöntők Bo3, döntő Bo5</small></h2>
                <PlayoffBracket po={poLol} seeds={lolSeeds.seeds} labels={['A csoport 1.', 'B csoport 1.', 'A csoport 2.', 'B csoport 2.']} final={lolSeeds.final}
                  per={bd.per} onOpen={setOpen} note={lolSeeds.final ? null : 'A párosítás a csoportkör után végleges. Addig a jelenlegi csoportállás szerinti csapatok látszanak, halványabban.'} />
              </div>
            )}
          </>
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
