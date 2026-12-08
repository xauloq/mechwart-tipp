// Belépők: lekérdezések, QR-tartalom, PNG-mentés
import { supabase } from './supabase';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
export const KINDS = { jatekos: 'Játékos', szervezo: 'Szervező', nezo: 'Néző' };
export const WALLET = process.env.NEXT_PUBLIC_GOOGLE_WALLET === '1' && !!process.env.NEXT_PUBLIC_SUPABASE_URL;

export const ticketUrl = (code) => `${typeof window !== 'undefined' ? window.location.origin : 'https://mechwartesport.xyz'}${base}/belepo/?k=${code}`;
export const walletUrl = (code) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/google-wallet?k=${code}`;
export const codeFrom = (text) => {
  const s = String(text || '').trim();
  const m = s.match(/[?&]k=([0-9a-f]{32})/i) || s.match(/^([0-9a-f]{32})$/i);
  return m ? m[1].toLowerCase() : null;
};
export const fmtNo = (n) => '#' + String(n ?? 0).padStart(4, '0');
export const fmtWhen = (iso) => {
  if (!iso) return 'Hamarosan';
  const d = new Date(iso);
  return d.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' }) + ' · ' + d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
};

export async function ticketByCode(code) {
  const { data, error } = await supabase.rpc('ticket_by_code', { p_code: code });
  if (error) throw error;
  return data && data[0] ? data[0] : null;
}
export async function myTickets() {
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user?.id;
  if (!uid) return [];
  const { data, error } = await supabase.from('tickets').select('code,no,kind,name,event_id').eq('user_id', uid).eq('revoked', false).order('no');
  if (error) throw error;
  return data || [];
}
export async function loadEvents() {
  const { data, error } = await supabase.from('events').select('*').order('created_at');
  if (error) throw error;
  return data || [];
}
export async function claimTicket(eventId) {
  const { data, error } = await supabase.rpc('claim_ticket', { p_event: eventId });
  if (error) throw error;
  return data;
}
export async function checkIn(code) {
  const { data, error } = await supabase.rpc('check_in', { p_code: code });
  if (error) throw error;
  return data;
}
// szervezői lista
export async function adminTickets(eventId) {
  const { data, error } = await supabase.from('tickets').select('id,no,code,kind,name,team,user_id,revoked,checked_in_at,created_at').eq('event_id', eventId).order('no');
  if (error) throw error;
  return data || [];
}
export async function adminCreate(rows) {
  const { data, error } = await supabase.from('tickets').insert(rows).select('id,no,code,kind,name,team,user_id,revoked,checked_in_at,created_at');
  if (error) throw error;
  return data || [];
}
export async function adminPatch(id, patch) {
  const { data, error } = await supabase.from('tickets').update(patch).eq('id', id).select('id');
  if (error) throw error;
  if (!data || !data.length) throw { message: 'Nincs jogosultságod ehhez a művelethez.' };
}
export async function adminRemove(id) {
  const { error } = await supabase.from('tickets').delete().eq('id', id);
  if (error) throw error;
}
export async function saveEvent(id, patch) {
  const { data, error } = await supabase.from('events').update(patch).eq('id', id).select('*');
  if (error) throw error;
  return data && data[0];
}

// ---------- QR ----------
export async function qrSvg(text) {
  const QR = (await import('qrcode')).default;
  return QR.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#050915', light: '#ffffff' } });
}
async function qrCanvas(text, size) {
  const QR = (await import('qrcode')).default;
  const c = document.createElement('canvas');
  await QR.toCanvas(c, text, { errorCorrectionLevel: 'M', margin: 0, width: size, color: { dark: '#050915', light: '#ffffff' } });
  return c;
}
const img = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

// ---------- a belépő képként (telefon háttérképnek is jó: 1080×1920) ----------
export async function ticketPng(t) {
  const W = 1080, H = 1920, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  await document.fonts?.ready;
  const F = (w, s) => `${w} ${s}px 'Inter Variable', Inter, 'Segoe UI', Arial, sans-serif`;

  // háttér
  g.fillStyle = '#050915'; g.fillRect(0, 0, W, H);
  let r = g.createRadialGradient(160, 380, 0, 160, 380, 900); r.addColorStop(0, 'rgba(13,57,124,.75)'); r.addColorStop(1, 'rgba(13,57,124,0)');
  g.fillStyle = r; g.fillRect(0, 0, W, H);
  r = g.createRadialGradient(950, 1500, 0, 950, 1500, 800); r.addColorStop(0, 'rgba(236,30,36,.32)'); r.addColorStop(1, 'rgba(236,30,36,0)');
  g.fillStyle = r; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.045)'; g.lineWidth = 2;
  for (let x = 0; x < W; x += 72) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 72) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }

  // fejléc
  const L = 90;
  g.fillStyle = '#ec1e24'; g.fillRect(L, 120, 14, 44); g.fillStyle = '#2f6fd6'; g.fillRect(L, 164, 14, 44);
  g.fillStyle = '#ff5a5f'; g.font = F(800, 26); g.letterSpacing = '6px'; g.fillText('MECHWART', L + 40, 148);
  g.fillStyle = '#fff'; g.font = F(900, 52); g.letterSpacing = '0px'; g.fillText('Esport Bajnokság', L + 40, 204);

  // típus
  const kc = t.kind === 'jatekos' ? '#ec1e24' : t.kind === 'szervezo' ? '#ffcf4a' : '#2f6fd6';
  const kt = (KINDS[t.kind] || '').toUpperCase();
  g.font = F(900, 30); g.letterSpacing = '5px';
  const kw = g.measureText(kt).width + 64;
  g.fillStyle = kc; roundRect(g, L, 300, kw, 66, 33); g.fill();
  g.fillStyle = t.kind === 'szervezo' ? '#1a1300' : '#fff'; g.fillText(kt, L + 32, 345);
  g.letterSpacing = '0px';

  // név, csapat
  g.fillStyle = '#fff'; let fs = 104; g.font = F(900, fs);
  while (g.measureText(t.name).width > W - 2 * L && fs > 56) { fs -= 4; g.font = F(900, fs); }
  g.fillText(t.name, L, 480);
  if (t.team) { g.fillStyle = '#c5cddc'; g.font = F(700, 44); g.fillText(t.team, L, 550); }

  // adatok
  const rows = [['RENDEZVÉNY', t.event_title || ''], ['HELYSZÍN', t.venue || ''], ['IDŐPONT', fmtWhen(t.starts_at)], ['BELÉPŐ', fmtNo(t.no)]];
  let y = 660;
  rows.forEach(([k, v], i) => {
    const x = i % 2 ? W / 2 + 10 : L, yy = y + Math.floor(i / 2) * 140;
    g.fillStyle = '#8b94a8'; g.font = F(800, 24); g.letterSpacing = '4px'; g.fillText(k, x, yy);
    g.letterSpacing = '0px'; g.fillStyle = '#fff';
    const max = W - x - L - (i % 2 ? 0 : W / 2 - L); let fz = 38; g.font = F(800, fz);
    while (g.measureText(v).width > max && fz > 26) { fz -= 2; g.font = F(800, fz); }
    let s = v; while (g.measureText(s).width > max && s.length > 4) s = s.slice(0, -2);
    g.fillText(s === v ? v : s + '…', x, yy + 52);
  });

  // QR
  const Q = 560, qx = (W - Q) / 2, qy = 1000;
  g.fillStyle = '#fff'; roundRect(g, qx - 40, qy - 40, Q + 80, Q + 80, 36); g.fill();
  g.drawImage(await qrCanvas(ticketUrl(t.code), Q), qx, qy, Q, Q);
  g.fillStyle = '#8b94a8'; g.font = F(700, 26); g.textAlign = 'center';
  g.fillText('Mutasd fel ezt a kódot a bejáratnál', W / 2, qy + Q + 100);
  g.textAlign = 'left';

  // támogatók
  const logos = await Promise.all(['deac', 'de', 'gepipari'].map((n) => img(`${base}/logok/${n}.png`)));
  let lx = W / 2 - (logos.length * 110 + (logos.length - 1) * 40) / 2;
  for (const im of logos) { if (im) { const h = 110, w = (im.width / im.height) * h; g.drawImage(im, lx + (110 - w) / 2, 1760, w, h); } lx += 150; }

  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
