'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { supabase, DEMO, signIn, isAdmin } from '../../lib/supabase';
import { WALLET, KINDS, ticketByCode, myTickets, loadEvents, claimTicket, checkIn, ticketPng, ticketUrl, walletUrl } from '../../lib/belepo';
import Ticket from '../../components/Ticket';
import { Avatar } from '../../components/Board';
import { Login, Logout, Check } from '../../components/icons';

const DEMO_T = { code: '0123456789abcdef0123456789abcdef', no: 1, kind: 'nezo', name: 'Kitano Endi', team: null, revoked: false, checked_in_at: null, event_id: 'teszt', event_title: 'Teszt belépő', venue: 'DEAC E-sport · Debrecen', starts_at: null };

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}
const RES = {
  ok: ['ok', 'Mehet be'],
  mar_bent: ['warn', 'Ezzel a belépővel már bementek'],
  visszavonva: ['bad', 'Visszavont belépő – nem mehet be'],
  ismeretlen: ['bad', 'Ismeretlen belépő'],
};

export default function Belepo() {
  const [code, setCode] = useState(null);
  const [t, setT] = useState(null);
  const [user, setUser] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [mine, setMine] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [copied, setCopied] = useState(false);

  const loadTicket = useCallback(async (c) => {
    if (DEMO) { setT({ ...DEMO_T, code: c }); return; }
    try { const x = await ticketByCode(c); setT(x); if (!x) setErr('Ilyen belépő nincs. Nézd meg, hogy a teljes linket nyitottad-e meg.'); }
    catch (e) { setErr(e.message || 'Nem sikerült betölteni a belépőt.'); }
  }, []);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('k');
    setCode(c);
    if (DEMO) { setUser({ name: 'Demó' }); if (c) setT({ ...DEMO_T, code: c }); setLoading(false); return; }
    const apply = async (session) => {
      const u = userFrom(session); setUser(u);
      setAdmin(u ? await isAdmin() : false);
      if (c) await loadTicket(c);
      else if (u) { try { const [m, e] = await Promise.all([myTickets(), loadEvents()]); setMine(m); setEvents(e); } catch (e) { setErr(e.message); } }
      setLoading(false);
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') apply(s); });
    return () => sub.subscription.unsubscribe();
  }, [loadTicket]);

  const login = () => signIn('/belepo/' + (code ? `?k=${code}` : ''));
  const logout = async () => { await supabase.auth.signOut(); };
  const open = (c) => { window.location.href = ticketUrl(c); };

  const claim = async (ev) => {
    setBusy(true); setErr('');
    try { const c = await claimTicket(ev); open(c); }
    catch (e) { setErr(e.message || 'Nem sikerült az igénylés.'); setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      const blob = await ticketPng(t);
      const file = new File([blob], `mechwart-belepo-${String(t.no).padStart(4, '0')}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Mechwart belépő' });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    } catch {}
    setBusy(false);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(ticketUrl(t.code)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {} };
  const doCheckIn = async () => {
    setBusy(true);
    try { const r = await checkIn(t.code); setRes(r); await loadTicket(t.code); } catch (e) { setRes({ allapot: 'hiba', msg: e.message }); }
    setBusy(false);
  };

  const ev = events.find((e) => e.spectators_open);
  const hasFor = (id) => mine.find((m) => m.event_id === id);

  return (
    <>
      <header className="top">
        <div className="row">
          <div className="mark" />
          <div className="brand"><small>MECHWART</small><b>Belépő</b></div>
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

      <main className="wrap bp">
        {loading && <div className="gate in"><p>Betöltés…</p></div>}

        {!loading && code && t && (
          <div className="bp-one in">
            <Ticket t={t} />
            <div className="bp-acts">
              {WALLET && !t.revoked && <a className="btn gw" href={walletUrl(t.code)}><span className="gw-ic" aria-hidden="true" />Hozzáadás a Google Wallethez</a>}
              <button type="button" className="btn" onClick={save} disabled={busy}>Mentés képként</button>
              <button type="button" className="btn ghost" onClick={copy}>{copied ? <><Check size={18} /> Másolva</> : 'Link másolása'}</button>
            </div>
            <p className="bp-tip">Tipp: a képet mentsd el a telefonodra, vagy tedd a Walletbe, hogy térerő nélkül is meglegyen. A kódot ne oszd meg másokkal, egy belépővel csak egyszer lehet bemenni.</p>

            {admin && (
              <section className="bp-adm">
                <h2>Beléptetés</h2>
                {res && <div className={`bp-res ${(RES[res.allapot] || ['bad'])[0]}`}>
                  <b>{res.allapot === 'hiba' ? res.msg : (RES[res.allapot] || ['', ''])[1]}</b>
                  {res.name && <span>{res.name} · {KINDS[res.kind]}{res.team ? ' · ' + res.team : ''}</span>}
                </div>}
                {!res && <button type="button" className="btn big green" onClick={doCheckIn} disabled={busy || t.revoked || !!t.checked_in_at}>
                  {t.checked_in_at ? 'Már belépett' : t.revoked ? 'Visszavont belépő' : 'Beléptetés'}</button>}
                <Link href="/admin/belepok/" className="btn ghost sm">Beléptetés kamerával · lista</Link>
              </section>
            )}
          </div>
        )}

        {!loading && code && !t && <div className="gate in"><h1>Belépő</h1><p>{err || 'Ilyen belépő nincs.'}</p></div>}

        {!loading && !code && !user && (
          <div className="gate in">
            <h1>Belépő a Mechwart-döntőre</h1>
            <p>Nézőként a Discord-fiókoddal igényelhetsz belépőt. A belépőn lévő QR-kódot kell felmutatnod a bejáratnál, telefonon vagy kinyomtatva. Androidon és iPhone-on is működik, alkalmazás nélkül.</p>
            <button type="button" className="btn big" onClick={login}><Login size={20} /> Belépés Discorddal</button>
          </div>
        )}

        {!loading && !code && user && (
          <div className="gate in">
            <h1>Belépőid</h1>
            {mine.length > 0 && <div className="bp-list">
              {mine.map((m) => <button type="button" key={m.code} className="bp-item" onClick={() => open(m.code)}>
                <span>{KINDS[m.kind]} · #{String(m.no).padStart(4, '0')}</span><b>{m.name}</b><em>Megnyitás →</em></button>)}
            </div>}
            {ev && !hasFor(ev.id) && <>
              <p>Igényelhetsz nézői belépőt erre: <b>{ev.title}</b>{ev.venue ? ` · ${ev.venue}` : ''}.</p>
              <button type="button" className="btn big" onClick={() => claim(ev.id)} disabled={busy}>Nézői belépő igénylése</button>
            </>}
            {!ev && mine.length === 0 && <p>Most nincs nyitva a nézői belépők igénylése. Figyeld a Discordot.</p>}
            {err && <p className="bp-err">{err}</p>}
          </div>
        )}
      </main>
    </>
  );
}
