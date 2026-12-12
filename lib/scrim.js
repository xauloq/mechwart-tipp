// Scrimek: lekérdezések, idősávok számolása (Europe/Budapest), szervervezérlés hívása
import { supabase } from './supabase';

export const MAPS = { de_ancient: 'Ancient', de_anubis: 'Anubis', de_cache: 'Cache', de_dust2: 'Dust II', de_inferno: 'Inferno', de_mirage: 'Mirage', de_nuke: 'Nuke' };
export const STATUS = { nyitott: 'Ellenfélre vár', megerositett: 'Megerősítve', fut: 'Fut', lezart: 'Lezárult', lemondva: 'Lemondva' };
export const DAYS = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap'];
export const SERVER = 'mechwart.ggwp.cc:25366';
const TZ = 'Europe/Budapest';

// ---------- idő ----------
const parts = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' })
  .formatToParts(d).map((p) => [p.type, p.value]));
export const localDay = (d) => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; };
export const hhmm = (d) => new Date(d).toLocaleTimeString('hu-HU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const fmtMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const parseHHMM = (s) => { const [h, m] = String(s).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
// budapesti dátum (YYYY-MM-DD) + perc → UTC Date
export function budapest(day, min) {
  const [y, mo, d] = day.split('-').map(Number);
  let t = Date.UTC(y, mo - 1, d, Math.floor(min / 60), min % 60);
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(t));
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    t -= shown - Date.UTC(y, mo - 1, d, Math.floor(min / 60), min % 60);
  }
  return new Date(t);
}
export function dayLabel(day) {
  const dt = budapest(day, 12 * 60);
  const wd = (dt.getUTCDay() + 6) % 7;
  return { name: DAYS[wd], short: dt.toLocaleDateString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric' }), iso: wd + 1 };
}

// a következő napok foglalható sávjai
export function slots(set, blocks) {
  if (!set) return [];
  const out = [], blocked = new Map(blocks.map((b) => [b.day, b.reason || 'lezárva']));
  const today = localDay(new Date());
  for (let i = 0; i <= set.days_ahead; i++) {
    const day = localDay(new Date(budapest(today, 12 * 60).getTime() + i * 86400000));
    const lab = dayLabel(day);
    if (!set.days.includes(lab.iso)) continue;
    const s = [];
    for (let m = set.start_min; m + set.slot_min <= set.end_min; m += set.slot_min) {
      const start = budapest(day, m);
      if (start.getTime() < Date.now() + 30 * 60000) continue;
      s.push({ start, end: new Date(start.getTime() + set.slot_min * 60000), label: `${fmtMin(m)}–${fmtMin(m + set.slot_min)}` });
    }
    if (s.length || blocked.has(day)) out.push({ day, ...lab, blocked: blocked.get(day) || null, slots: blocked.has(day) ? [] : s });
  }
  return out;
}

// ---------- adatok ----------
export async function loadAll() {
  const since = new Date(Date.now() - 36 * 3600000).toISOString();
  const [s, b, k, t] = await Promise.all([
    supabase.from('scrim_settings').select('*').eq('id', 1).single(),
    supabase.from('scrim_blocks').select('*').order('day'),
    supabase.from('scrim_bookings').select('id,no,starts_at,ends_at,team1,team2,invited,map,status,note,last_error,loaded_at').gte('ends_at', since).order('starts_at'),
    supabase.rpc('scrim_teams'),
  ]);
  for (const r of [s, b, k, t]) if (r.error) throw r.error;
  return { settings: s.data, blocks: b.data || [], bookings: k.data || [], teams: (t.data || []).map((x) => (typeof x === 'string' ? x : Object.values(x)[0])) };
}
export async function myTeams() {
  const { data, error } = await supabase.rpc('scrim_my_teams');
  if (error) return [];
  return (data || []).map((x) => (typeof x === 'string' ? x : Object.values(x)[0]));
}
const rpc = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw error; return data; };
export const book = (team, start, opponent, map, note) => rpc('scrim_book', { p_team: team, p_start: start.toISOString(), p_opponent: opponent || null, p_map: map || null, p_note: note || null });
export const accept = (id, team) => rpc('scrim_accept', { p_id: id, p_team: team });
export const cancel = (id) => rpc('scrim_cancel', { p_id: id });
export const connectPw = (id) => rpc('scrim_connect', { p_id: id });

// ---------- szervező ----------
export async function saveSettings(patch) {
  const { data, error } = await supabase.from('scrim_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1).select('*');
  if (error) throw error;
  if (!data || !data.length) throw { message: 'Nincs jogosultságod ehhez a művelethez.' };
  return data[0];
}
export async function addBlock(day, reason) { const { error } = await supabase.from('scrim_blocks').insert({ day, reason: reason || null }); if (error) throw error; }
export async function removeBlock(day) { const { error } = await supabase.from('scrim_blocks').delete().eq('day', day); if (error) throw error; }
export async function captains() { const { data, error } = await supabase.from('scrim_captains').select('*').order('team'); if (error) throw error; return data || []; }
export async function addCaptain(team, discord) { const { error } = await supabase.from('scrim_captains').insert({ team, discord: discord.trim().toLowerCase() }); if (error) throw error; }
export async function removeCaptain(team, discord) { const { error } = await supabase.from('scrim_captains').delete().eq('team', team).eq('discord', discord); if (error) throw error; }
export async function rosters() { const { data, error } = await supabase.from('scrim_rosters').select('*').order('team'); if (error) throw error; return data || []; }

// a szervert vezérlő Edge Function hívása (szervezői joggal)
export async function server(op, extra = {}) {
  const { data } = await supabase.auth.getSession();
  const tok = data.session?.access_token;
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/scrim?action=admin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '' },
    body: JSON.stringify({ op, ...extra }),
  }).catch(() => null);
  if (!r) return { ok: false, error: 'A szervervezérlő függvény nem érhető el (telepítve van a „scrim” Edge Function?).' };
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) return { ok: false, error: 'A „scrim” Edge Function még nincs telepítve.' };
  return r.ok ? j : { ok: false, error: j.error || `Hiba (${r.status})` };
}

// ---------- heti nézet ----------
const DAY_MS = 86400000;
// a hét napjai (hétfőtől), budapesti dátumként; offset = hány héttel a mostani után
export function weekDays(offset = 0) {
  const today = localDay(new Date());
  const iso = dayLabel(today).iso;                                   // 1 = hétfő
  const mon = budapest(today, 12 * 60).getTime() - (iso - 1) * DAY_MS + offset * 7 * DAY_MS;
  return Array.from({ length: 7 }, (_, i) => localDay(new Date(mon + i * DAY_MS)));
}
export function slotTimes(set) {
  const out = [];
  if (!set) return out;
  for (let m = set.start_min; m + set.slot_min <= set.end_min; m += set.slot_min) out.push(m);
  return out;
}
export async function loadMatches(fromIso, toIso) {
  const { data } = await supabase.from('matches').select('id,game,round,team1,team2,kickoff').gte('kickoff', fromIso).lt('kickoff', toIso).order('kickoff');
  return data || [];
}
export function until(d) {
  const ms = new Date(d).getTime() - Date.now();
  if (ms <= 0) return 'most';
  const m = Math.round(ms / 60000), h = Math.floor(m / 60), dd = Math.floor(h / 24);
  if (dd >= 1) return `${dd} nap ${h % 24} óra múlva`;
  if (h >= 1) return `${h} óra ${m % 60} perc múlva`;
  return `${m} perc múlva`;
}
// csapat jelvény színe a névből
export function teamHue(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
export const initials = (name) => String(name).replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
