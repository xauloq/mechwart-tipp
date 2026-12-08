'use client';
import { useEffect, useState } from 'react';
import { asset } from '../lib/supabase';
import { KINDS, fmtNo, fmtWhen, qrSvg, ticketUrl } from '../lib/belepo';

// A belépő kártyája: a Mechwart-arculat (sötétkék, piros-kék csík, Inter), középen a QR-kód
export default function Ticket({ t }) {
  const [svg, setSvg] = useState('');
  useEffect(() => { let on = true; qrSvg(ticketUrl(t.code)).then((s) => on && setSvg(s)); return () => { on = false; }; }, [t.code]);
  const state = t.revoked ? 'rev' : t.checked_in_at ? 'in' : '';
  return (
    <article className={`tk ${t.kind} ${state}`} aria-label={`Belépő: ${t.name}`}>
      <div className="tk-head">
        <div className="mark" />
        <div className="brand"><small>MECHWART</small><b>Esport Bajnokság</b></div>
        <span className="tk-kind">{KINDS[t.kind]}</span>
      </div>
      <div className="tk-name">
        <h1>{t.name}</h1>
        {t.team && <p>{t.team}</p>}
      </div>
      <dl className="tk-f">
        <div><dt>Rendezvény</dt><dd>{t.event_title}</dd></div>
        <div><dt>Belépő</dt><dd>{fmtNo(t.no)}</dd></div>
        <div><dt>Helyszín</dt><dd>{t.venue || '–'}</dd></div>
        <div><dt>Időpont</dt><dd>{fmtWhen(t.starts_at)}</dd></div>
      </dl>
      <div className="tk-qr">
        <div className="tk-qrbox" aria-label="QR-kód a beléptetéshez" dangerouslySetInnerHTML={{ __html: svg }} />
        {state === 'in' && <div className="tk-stamp ok">Belépve · {new Date(t.checked_in_at).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}</div>}
        {state === 'rev' && <div className="tk-stamp bad">Visszavont belépő</div>}
      </div>
      <p className="tk-hint">Mutasd fel ezt a kódot a bejáratnál</p>
      <div className="tk-logos">
        {['deac', 'de', 'gepipari'].map((n) => <img key={n} src={asset(`/logok/${n}.png`)} alt="" />)}
      </div>
    </article>
  );
}
