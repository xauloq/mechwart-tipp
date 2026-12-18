// Egyeztető chat: lekérdezések, időpontok, push-feliratkozás
import { supabase, asset } from './supabase';

const TZ = 'Europe/Budapest';
const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};

export const myMatches = () => rpc('egy_my_matches');
export const messages = (match) => rpc('egy_messages', { p_match: match });
export const send = (match, body) => rpc('egy_send', { p_match: match, p_body: body });
export const propose = (match, slots, note) => rpc('egy_propose', { p_match: match, p_slots: slots, p_note: note || null });
export const answer = (msg, slot) => rpc('egy_answer', { p_msg: msg, p_slot: slot || null });
export const withdraw = (msg) => rpc('egy_withdraw', { p_msg: msg });
export const approve = (msg, slot) => rpc('egy_approve', { p_msg: msg, p_slot: slot || null });
export const removeMsg = (msg) => rpc('egy_delete', { p_msg: msg });
export const markRead = (match) => rpc('egy_mark_read', { p_match: match });
export const checkSlot = (match, slot) => rpc('egy_check_slot', { p_match: match, p_slot: slot });

export function subscribeThread(match, onChange) {
  const ch = supabase.channel(`egy-${match}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'match_messages', filter: `match_id=eq.${match}` }, onChange)
    .subscribe();
  return () => supabase.removeChannel(ch);
}

// ---------- idő ----------
export const fmtWhen = (d, opts = {}) => new Date(d).toLocaleString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', ...opts });
export const fmtTime = (d) => new Date(d).toLocaleTimeString('hu-HU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const fmtAgo = (d) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'most';
  if (s < 3600) return `${Math.floor(s / 60)} perce`;
  if (s < 86400) return `${Math.floor(s / 3600)} órája`;
  return new Date(d).toLocaleDateString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric' });
};
export const TIMES = (() => { const out = []; for (let m = 15 * 60; m <= 21 * 60 + 45; m += 15) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); return out; })();
// budapesti dátum + óra:perc → ISO (UTC)
export function slotIso(day, hm) {
  const [y, mo, d] = day.split('-').map(Number); const [h, mi] = hm.split(':').map(Number);
  let t = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    t -= Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Date.UTC(y, mo - 1, d, h, mi);
  }
  return new Date(t).toISOString();
}
export const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

// ---------- push ----------
// a webes push nyilvános kulcsa (nem titok; a titkos párja csak a Supabase-ben van)
const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || 'BPYyeCyFRyXgxyAd4vID1O5haG0y1fMSQkQcYfukHkWxv8o5w5wT9JMIJV6yKEYd78NLD_U6mv6D_bzBF7QJfpE';
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID;
export const isIOS = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);

const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration(asset('/'));
  const sub = reg && (await reg.pushManager.getSubscription());
  return sub ? 'on' : 'off';
}

export async function enablePush() {
  const reg = (await navigator.serviceWorker.getRegistration(asset('/'))) || (await navigator.serviceWorker.register(asset('/sw.js'), { scope: asset('/') }));
  await navigator.serviceWorker.ready;
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Az értesítések nincsenek engedélyezve a böngészőben.');
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) }));
  const j = sub.toJSON();
  await rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent });
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration(asset('/'));
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) { try { await rpc('push_unsubscribe', { p_endpoint: sub.endpoint }); } catch {} await sub.unsubscribe(); }
}
