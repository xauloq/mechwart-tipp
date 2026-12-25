'use client';
// Karácsonyi díszítés: hóesés, égősor a lap tetején, mikulássapka a logón, üdvözlő címke.
// Csak december 1. és január 6. között jelenik meg, utána magától eltűnik. A hóesés kikapcsolható.
import { useEffect, useRef, useState } from 'react';

const KEY = 'mw-hoeses';
const COLORS = ['#ff4b55', '#ffc83d', '#39d07a', '#4f9bff'];

export const isXmas = (d = new Date()) => {
  const m = d.getMonth(), day = d.getDate();
  return (m === 11 && day >= 1) || (m === 0 && day <= 6);
};

function Snow() {
  const ref = useRef(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current, ctx = cv.getContext('2d');
    let w = 0, h = 0, dpr = 1, raf = 0, flakes = [];
    const make = (top) => ({ x: Math.random() * w, y: top ? -10 : Math.random() * h, r: 0.8 + Math.random() * 2, vy: 0.25 + Math.random() * 0.7, ph: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5 });
    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2); w = window.innerWidth; h = window.innerHeight;
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(90, w / 16));
      while (flakes.length < n) flakes.push(make(false));
      flakes.length = n;
    };
    const tick = (t) => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy; f.x += Math.sin(t / 1600 + f.ph) * 0.35;
        if (f.y > h + 10) Object.assign(f, make(true));
        ctx.globalAlpha = f.a; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    const vis = () => { cancelAnimationFrame(raf); if (document.visibilityState === 'visible') raf = requestAnimationFrame(tick); };
    size(); raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size); document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return <canvas ref={ref} className="xm-snow" aria-hidden="true" />;
}

export default function Xmas() {
  const [on, setOn] = useState(false);
  const [snow, setSnow] = useState(true);
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!isXmas()) return;
    setOn(true);
    document.documentElement.classList.add('xmas');
    try { if (localStorage.getItem(KEY) === '0') setSnow(false); } catch { /* privát mód */ }
    const fit = () => setN(Math.ceil(window.innerWidth / 46) + 1);
    fit(); window.addEventListener('resize', fit);
    return () => { document.documentElement.classList.remove('xmas'); window.removeEventListener('resize', fit); };
  }, []);

  if (!on) return null;
  const toggle = () => setSnow((s) => { try { localStorage.setItem(KEY, s ? '0' : '1'); } catch { /* nem baj */ } return !s; });

  return (
    <>
      {snow && <Snow />}
      <div className="xm-lights" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => <i key={i} style={{ left: i * 46 + 23, '--c': COLORS[i % 4], animationDelay: `${(i % 5) * 0.37}s` }} />)}
      </div>
      <div className="xm-pill">
        <span className="xm-hi">Kellemes ünnepeket!</span>
        <button type="button" onClick={toggle} aria-pressed={snow} title={snow ? 'Hóesés kikapcsolása' : 'Hóesés bekapcsolása'}>
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 4l3 2 3-2M9 20l3-2 3 2M4.6 10.4l.9-3.4 3.4-.9M19.4 13.6l-.9 3.4-3.4.9M19.4 10.4l-.9-3.4-3.4-.9M4.6 13.6l.9 3.4 3.4.9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {snow ? 'Hó: be' : 'Hó: ki'}
        </button>
      </div>
    </>
  );
}
