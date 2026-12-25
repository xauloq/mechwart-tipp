'use client';
// Ágrajzok: svájci szakasz (mérleg szerinti csoportok nyilakkal) és playoff fa
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import TeamBadge from './TeamBadge';
import { Trophy, Chart } from './icons';
import { recLabel } from '../lib/bajnoksag';
import { useLive, mapName } from '../lib/elo';

const TZ = 'Europe/Budapest';
const short = (d) => new Date(d).toLocaleString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
const done = (m) => m && (m.winner === 1 || m.winner === 2);

// ---------- összekötő vonalak: a dobozok data-node azonosítói között ----------
function Wires({ edges, className = '', children }) {
  const ref = useRef(null);
  const [st, setSt] = useState({ w: 0, h: 0, paths: [] });
  const calc = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const base = el.getBoundingClientRect();
    const box = (id) => el.querySelector(`[data-node="${id}"]`)?.getBoundingClientRect();
    const paths = [];
    for (const e of edges) {
      const a = box(e.from), b = box(e.to);
      if (!a || !b) continue;
      const lose = e.kind.startsWith('l');
      const x1 = a.right - base.left, y1 = a.top - base.top + a.height * (e.from.startsWith('sf') ? 0.5 : lose ? 0.62 : 0.38);
      const x2 = b.left - base.left - 6, y2 = b.top - base.top + Math.min(b.height / 2, 42);
      const dx = Math.max(14, (x2 - x1) * 0.55);
      paths.push({ k: `${e.from}>${e.to}>${e.kind}`, d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, cls: e.kind });
    }
    setSt({ w: el.scrollWidth, h: el.scrollHeight, paths });
  }, [edges]);
  useLayoutEffect(() => {
    calc();
    const el = ref.current;
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    el.querySelectorAll('[data-node]').forEach((n) => ro.observe(n));
    document.fonts?.ready.then(calc);
    return () => ro.disconnect();
  }, [calc]);
  return (
    <div ref={ref} className={`wr ${className}`}>
      <svg className="wr-svg" width={st.w} height={st.h} aria-hidden="true">
        <defs>
          {['w', 'l', 'g'].map((k) => (
            <marker key={k} id={`wr-a-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" className={`wr-ah ${k}`} />
            </marker>
          ))}
        </defs>
        {st.paths.map((p) => <path key={p.k} d={p.d} className={`wr-p ${p.cls}`} markerEnd={`url(#wr-a-${p.cls.includes('g') ? 'g' : p.cls[0]})`} />)}
      </svg>
      {children}
    </div>
  );
}

// ---------- egy meccs a svájci ágrajzon ----------
function SMatch({ m, has, onOpen, live }) {
  const d = done(m);
  const lv = !d ? live.get(m.id) : null;
  const playing = lv?.status === 'elo';
  const row = (side) => {
    const t = side === 1 ? m.team1 : m.team2;
    const st = d ? (m.winner === side ? 'w' : 'l') : '';
    const sc = d ? (side === 1 ? m.score1 : m.score2) : playing ? (side === 1 ? lv.score1 : lv.score2) : null;
    return (
      <div className={`agm-t ${st}`}>
        <TeamBadge name={t} side={side} size="sm" />
        <span className="agm-n">{t}</span>
        {sc != null && <b className={`agm-s${playing ? ' lv' : ''}`}>{sc}</b>}
      </div>
    );
  };
  const Tag = has ? 'button' : 'div';
  return (
    <Tag type={has ? 'button' : undefined} className={`agm${has ? ' click' : ''}${playing || lv ? ' live' : ''}`} onClick={has ? () => onOpen(m.id) : undefined}
      title={has ? 'Statisztika megnyitása' : undefined}>
      {row(1)}{row(2)}
      {!d && <div className="agm-f">{playing ? <span className="lv"><i className="dot" /> Élő{lv.map ? ` · ${mapName(lv.map)}` : ''}</span> : lv ? <span className="lv">Szerver kész</span> : short(m.kickoff)}</div>}
    </Tag>
  );
}

export function SwissBracket({ br, exits, table, per, onOpen }) {
  const live = useLive();
  const scroller = useRef(null);
  const edges = [...br.edges, ...exits.edges];
  const recOf = (t) => table.find((x) => x.team === t);
  const go = (i) => scroller.current?.querySelectorAll('.sb-col')[i]?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  const full = () => { const el = scroller.current?.closest('.sb-wrap'); if (el?.requestFullscreen) el.requestFullscreen().catch(() => {}); };
  return (
    <div className="sb-wrap">
      <div className="sb-bar">
        <div className="sb-jump" role="group" aria-label="Ugrás körre">
          {br.cols.map((c, i) => <button key={c.n} type="button" onClick={() => go(i)}>{c.n}. kör</button>)}
          <button type="button" onClick={() => go(br.cols.length)}>Továbbjutás</button>
        </div>
        <div className="sb-legend">
          <span><i className="w" />győztes útja</span><span><i className="l" />vesztes útja</span><span><i className="g" />még nem dőlt el</span>
          <button type="button" className="sb-full" onClick={full}>Teljes képernyő</button>
        </div>
      </div>
      <div className="sb-scroll" ref={scroller}>
        <Wires edges={edges} className="sb">
          {br.cols.map((c) => (
            <div key={c.n} className={`sb-col${c.ghost ? ' ghost' : ''}`}>
              <div className="sb-ch"><b>{c.n}. kör</b><span>Bo1{c.ghost ? ' · sorsolás később' : c.complete ? ' · lejátszva' : ''}</span></div>
              <div className="sb-pools">
                {c.pools.map((p) => (
                  <section key={p.key} data-node={`s${c.n}:${p.key}`} tabIndex={p.bye ? 0 : undefined} aria-describedby={p.bye ? `bye-tip-${c.n}` : undefined} className={`sb-pool${p.ghost ? ' ghost' : ''}${p.bye ? ' bye down' : p.mixed ? ' mixed' : p.w > p.l ? ' up' : p.w < p.l ? ' down' : ''}`}>
                    <header><b>{p.bye ? <>Erőnyerő <i className="sb-q" aria-hidden="true">?</i></> : recLabel(p.key)}</b><span>{p.bye ? `${recLabel(p.recs[0])} mérleggel` : p.mixed ? 'átsorolt' : p.ghost ? (p.teams.length ? `${p.teams.length} csapat` : '') : `${p.matches.length} meccs`}</span></header>
                    {p.matches.map((m) => <SMatch key={m.id} m={m} has={per.has(m.id)} onOpen={onOpen} live={live} />)}
                    {p.bye && <ul className="sb-wait">{p.teams.map((t) => <li key={t}><TeamBadge name={t} side={1} size="sm" />{t}</li>)}</ul>}
                    {p.bye && (
                      <div className="sb-tip" role="tooltip" id={`bye-tip-${c.n}`}>
                        <b>Mi az az erőnyerő?</b>
                        <p>Ebben a körben páratlan a csapatok száma, így egy csapatnak nem jut ellenfél. Ő az erőnyerő: meccs nélkül kap egy győzelmet.</p>
                        <b>Miért ők?</b>
                        <p>A szabály szerint a tabella utolsó helyén álló csapat kapja, a mérleg, majd a Buchholz alapján. {/^[aáeéiíoóöőuúüű]/i.test(p.teams[0] || '') ? 'Az' : 'A'} {p.teams[0]} a kör előtt {recLabel(p.recs[0])} mérleggel állt az utolsó helyen.</p>
                        <p className="sb-tip-n">A győzelem a mérlegbe beszámít, körkülönbséget nem hoz.</p>
                      </div>
                    )}
                    {p.ghost && (p.teams.length
                      ? <ul className="sb-wait">{p.teams.map((t) => <li key={t}><TeamBadge name={t} side={1} size="sm" />{t}</li>)}</ul>
                      : <p className="sb-tbd">Az előző kör után derül ki</p>)}
                  </section>
                ))}
              </div>
            </div>
          ))}
          <div className="sb-col sb-end">
            <div className="sb-ch"><b>Továbbjutás</b><span>{br.finished ? 'végleges' : 'jelenlegi állás'}</span></div>
            <div className="sb-pools">
              <section data-node="po" className={`sb-out po${br.finished ? '' : ' prov'}`}>
                <header><b>Playoff</b><span>{br.finished ? '1–4. hely' : 'most az 1–4.'}</span></header>
                <ol>{exits.top.map((t, i) => <li key={t}><i>{i + 1}.</i><TeamBadge name={t} side={1} size="sm" /><span>{t}</span><small>{recOf(t)?.w}–{recOf(t)?.l}</small></li>)}</ol>
              </section>
              <section data-node="ki" className={`sb-out ki${br.finished ? '' : ' prov'}`}>
                <header><b>{br.finished ? 'Kiesett' : 'Most kívül'}</b><span>5–{4 + exits.rest.length}. hely</span></header>
                <ol start={5}>{exits.rest.map((t, i) => <li key={t}><i>{i + 5}.</i><span>{t}</span><small>{recOf(t)?.w}–{recOf(t)?.l}</small></li>)}</ol>
              </section>
            </div>
          </div>
        </Wires>
      </div>
    </div>
  );
}

// ---------- playoff ----------
function PMatch({ id, title, bo, m, ph, per, onOpen, live, champ }) {
  const d = done(m);
  const lv = m && !d ? live.get(m.id) : null;
  const playing = lv?.status === 'elo';
  const has = m && per.has(m.id);
  // ph: [{ n: név vagy felirat, k: 'team' (végleges) | 'prov' (jelenlegi állás szerint) | 'ph' (felirat) }]
  const row = (side) => {
    const t = m ? (side === 1 ? m.team1 : m.team2) : null;
    const p = t ? { n: t, k: 'team' } : ph[side - 1];
    const st = d ? (m.winner === side ? 'w' : 'l') : '';
    const sc = d ? (side === 1 ? m.score1 : m.score2) : playing ? (side === 1 ? lv.series1 : lv.series2) : null;
    return (
      <div className={`pm-t ${st} k-${p.k}`}>
        {p.k === 'ph' ? <span className="pm-dot" /> : <TeamBadge name={p.n} side={side} size="sm" />}
        <span className="pm-n">{p.n}</span>
        {sc != null && <b className={playing ? 'lv' : ''}>{sc}</b>}
      </div>
    );
  };
  const Tag = has ? 'button' : 'section';
  return (
    <Tag type={has ? 'button' : undefined} data-node={id} className={`pm${has ? ' click' : ''}${lv ? ' live' : ''}${champ ? ' fin' : ''}`} onClick={has ? () => onOpen(m.id) : undefined}>
      <header><b>{title}</b><span>{bo}</span></header>
      {row(1)}{row(2)}
      <footer>
        {d ? (has ? <><Chart size={12} /> Statisztika</> : 'Lejátszva')
          : playing ? <span className="lv"><i className="dot" /> Élő · {lv.score1}:{lv.score2}{lv.map ? ` · ${mapName(lv.map)}` : ''}</span>
          : m ? short(m.kickoff) : 'Időpont később'}
      </footer>
    </Tag>
  );
}

// seeds: a 4 kiemelt sorrendben (1–4), labels: a helyük felirata; az 1. elődöntő 1–4, a 2. elődöntő 2–3
export function PlayoffBracket({ po, seeds, labels, final: fixed, per, onOpen, finalBo = 'Bo5', note }) {
  const live = useLive();
  const seed = (i) => (seeds[i] ? { n: seeds[i], k: fixed ? 'team' : 'prov' } : { n: labels[i], k: 'ph' });
  const win = (m, n) => (done(m) ? { n: m.winner === 1 ? m.team1 : m.team2, k: 'team' } : { n: `${n}. elődöntő győztese`, k: 'ph' });
  const lose = (m, n) => (done(m) ? { n: m.winner === 1 ? m.team2 : m.team1, k: 'team' } : { n: `${n}. elődöntő vesztese`, k: 'ph' });
  const ph = {
    sf1: [seed(0), seed(3)],
    sf2: [seed(1), seed(2)],
    fin: [win(po.sf[0], 1), win(po.sf[1], 2)],
    bro: [lose(po.sf[0], 1), lose(po.sf[1], 2)],
  };
  const edges = [
    { from: 'sf1', to: 'fin', kind: done(po.sf[0]) ? 'w' : 'w g' },
    { from: 'sf2', to: 'fin', kind: done(po.sf[1]) ? 'w' : 'w g' },
    { from: 'sf1', to: 'bro', kind: done(po.sf[0]) ? 'l' : 'l g' },
    { from: 'sf2', to: 'bro', kind: done(po.sf[1]) ? 'l' : 'l g' },
    { from: 'fin', to: 'cup', kind: po.champion ? 'w' : 'w g' },
  ];
  const second = po.fin && done(po.fin) ? (po.fin.winner === 1 ? po.fin.team2 : po.fin.team1) : null;
  const third = po.bronze && done(po.bronze) ? (po.bronze.winner === 1 ? po.bronze.team1 : po.bronze.team2) : null;
  return (
    <div className="pb-scroll">
      <Wires edges={edges} className="pb">
        <div className="pb-col sf">
          <PMatch id="sf1" title="1. elődöntő" bo="Bo3" m={po.sf[0]} ph={ph.sf1} per={per} onOpen={onOpen} live={live} />
          <PMatch id="sf2" title="2. elődöntő" bo="Bo3" m={po.sf[1]} ph={ph.sf2} per={per} onOpen={onOpen} live={live} />
        </div>
        <div className="pb-col mid">
          <PMatch id="fin" title="Döntő" bo={finalBo} m={po.fin} ph={ph.fin} per={per} onOpen={onOpen} live={live} champ />
          <PMatch id="bro" title="3. helyért" bo="Bo3" m={po.bronze} ph={ph.bro} per={per} onOpen={onOpen} live={live} />
        </div>
        <div className="pb-col end">
          <section data-node="cup" className={`pb-cup${po.champion ? ' won' : ''}`}>
            <Trophy size={30} />
            <small>Bajnok</small>
            <b>{po.champion || 'A döntő győztese'}</b>
          </section>
          <div className="pb-podium">
            <div><small>2. hely</small><b>{second || '–'}</b></div>
            <div><small>3. hely</small><b>{third || '–'}</b></div>
          </div>
        </div>
      </Wires>
      {note && <p className="bk-note">{note}</p>}
    </div>
  );
}
