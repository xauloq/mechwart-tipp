'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase, DEMO, signIn } from '../lib/supabase';
import Glass from './Glass';
import { Avatar } from './Board';
import { Target, Trophy, Users, Chat, Edit, Login, Logout, Bell } from './icons';

// Közös navigáció: asztalon lebegő kapszula csúszó kiemeléssel, telefonon alsó fülsor (mint egy iOS-app).
// A gyökér-layoutban él, így oldalváltáskor nem töltődik újra, a kiemelés átcsúszik az új fülre.

const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || '');
const strip = (p) => (BASE && p.startsWith(BASE) ? p.slice(BASE.length) || '/' : p);

function userFrom(session) {
  const u = session?.user; if (!u) return null;
  const m = u.user_metadata || {};
  return { id: u.id, name: m.custom_claims?.global_name || m.full_name || (m.name || '').replace(/#0$/, ''), avatar: m.avatar_url || null };
}

export default function Nav() {
  const path = strip(usePathname() || '/');
  const [user, setUser] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [egy, setEgy] = useState(null);
  const [menu, setMenu] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [ind, setInd] = useState(null);
  const [hov, setHov] = useState(null);
  const refs = useRef({});
  const barRef = useRef(null);
  const menuRef = useRef(null);

  const hidden = path.startsWith('/admin') || path.startsWith('/belepo');

  const loadExtra = useCallback(async () => {
    if (DEMO) return;
    const [{ data: a }, { data: e, error }] = await Promise.all([supabase.rpc('is_admin'), supabase.rpc('egy_my_matches')]);
    setAdmin(a === true);
    setEgy(!error && e ? { n: e.length, unread: e.reduce((s, m) => s + (m.unread || 0), 0) } : null);
  }, []);

  useEffect(() => {
    if (DEMO) { setUser({ name: 'Te (demó)' }); setAdmin(true); setEgy({ n: 2, unread: 2 }); return; }
    const apply = (session) => { const u = userFrom(session); setUser(u); if (u) loadExtra(); else { setAdmin(false); setEgy(null); } };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') apply(s); });
    return () => sub.subscription.unsubscribe();
  }, [loadExtra]);

  // olvasatlanok frissítése oldalváltáskor és percenként
  useEffect(() => { if (user && !DEMO) loadExtra(); }, [path, user, loadExtra]);
  useEffect(() => { if (!user || DEMO) return; const iv = setInterval(loadExtra, 60000); return () => clearInterval(iv); }, [user, loadExtra]);

  useEffect(() => {
    const f = () => setStuck(window.scrollY > 8);
    f(); addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, [path]);

  useEffect(() => {
    if (!menu) return;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    const esc = (e) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);
  useEffect(() => setMenu(false), [path]);

  const items = [
    { k: 'tipp', href: '/', label: 'Tippek', Icon: Target, on: path === '/' || path.startsWith('/aszf') },
    { k: 'bajnoksag', href: '/bajnoksag/', label: 'Bajnokság', Icon: Trophy, on: path.startsWith('/bajnoksag') },
    { k: 'scrim', href: '/scrim/', label: 'Scrimek', Icon: Users, on: path.startsWith('/scrim') },
    ...(egy && egy.n > 0 ? [{ k: 'egy', href: '/egyeztetes/', label: 'Egyeztetés', Icon: Chat, on: path.startsWith('/egyeztetes'), badge: egy.unread }] : []),
    ...(admin ? [{ k: 'admin', href: '/admin/', label: 'Szervezés', Icon: Edit, on: false }] : []),
  ];
  const active = items.find((i) => i.on)?.k;

  // a csúszó kiemelés helye
  const measure = useCallback(() => {
    const el = active && refs.current[active];
    if (!el || !barRef.current) { setInd(null); return; }
    setInd({ x: el.offsetLeft, w: el.offsetWidth });
  }, [active]);
  useLayoutEffect(() => { measure(); }, [measure, items.length, egy?.unread]);
  useEffect(() => { addEventListener('resize', measure); return () => removeEventListener('resize', measure); }, [measure]);

  if (hidden) return null;

  const login = async () => { if (!DEMO) await signIn(path); };
  const logout = async () => { setMenu(false); if (!DEMO) await supabase.auth.signOut(); };

  return (
    <>
      <Glass as="header" refract className={`nv${stuck ? ' stuck' : ''}`}>
        <div className="nv-row">
          <Link href="/" className="nv-brand" aria-label="Mechwart – főoldal">
            <span className="mark" />
            <span className="nv-bt"><small>MECHWART</small><b>Esport</b></span>
          </Link>

          <nav className="nv-seg" ref={barRef} aria-label="Fő navigáció" onPointerLeave={() => setHov(null)}>
            {ind && <span className="nv-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden="true" />}
            {hov && <span className="nv-hov" style={{ transform: `translateX(${hov.x}px)`, width: hov.w }} aria-hidden="true" />}
            {items.map(({ k, href, label, badge, on }) => (
              <Link key={k} href={href} ref={(el) => { refs.current[k] = el; }} className={`nv-a${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}
                onPointerEnter={(e) => setHov({ x: e.currentTarget.offsetLeft, w: e.currentTarget.offsetWidth })}>
                {label}{badge > 0 && <i className="nv-badge">{badge}</i>}
              </Link>
            ))}
          </nav>

          <div className="nv-end" ref={menuRef}>
            {user ? (
              <>
                <button type="button" className={`nv-me${menu ? ' open' : ''}`} onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label="Fiók">
                  <Avatar name={user.name} url={user.avatar} />
                  <span className="nv-un">{user.name}</span>
                </button>
                <div className={`nv-menu${menu ? ' open' : ''}`} role="menu" aria-hidden={!menu}>
                  <div className="nv-mh"><Avatar name={user.name} url={user.avatar} /><span><b>{user.name}</b><small>{admin ? 'Szervező' : egy?.n ? 'Csapatkapitány' : 'Discord-fiók'}</small></span></div>
                  {egy?.n > 0 && <Link href="/egyeztetes/" role="menuitem" className="nv-mi"><Bell size={17} />Értesítések és egyeztetés</Link>}
                  {admin && <Link href="/admin/" role="menuitem" className="nv-mi"><Edit size={17} />Szervezői felület</Link>}
                  <button type="button" role="menuitem" className="nv-mi out" onClick={logout}><Logout size={17} />Kilépés</button>
                </div>
              </>
            ) : (
              <button type="button" className="btn sm nv-login" onClick={login}><Login size={16} /><span>Belépés</span></button>
            )}
          </div>
        </div>
      </Glass>

      {/* telefonon: alsó fülsor */}
      <nav className="nv-tabs" aria-label="Fő navigáció (mobil)">
        {items.filter((i) => i.k !== 'admin').map(({ k, href, label, Icon, badge, on }) => (
          <Link key={k} href={href} className={`nv-t${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
            <span className="nv-ti"><Icon size={22} />{badge > 0 && <i className="nv-badge">{badge}</i>}</span>
            <span className="nv-tl">{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
