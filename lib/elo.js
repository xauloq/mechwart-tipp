'use client';
// Élő állás a szerverről (cs_live tábla, Supabase Realtime). Egy közös feliratkozás az egész oldalnak.
import { useSyncExternalStore } from 'react';
import { supabase, DEMO } from './supabase';

let map = new Map();
const subs = new Set();
let started = false;
const emit = () => { map = new Map(map); subs.forEach((f) => f()); };
const ACTIVE = ['betoltve', 'elo'];

function put(row) {
  if (!row?.match_id) return;
  const was = map.get(row.match_id);
  if (ACTIVE.includes(row.status)) map.set(row.match_id, row);
  else map.delete(row.match_id);
  emit();
  // a meccs véget ért: az oldalak újratölthetik az eredményt és a tabellát
  if (row.status === 'vege' && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('mw-eredmeny', { detail: row.match_id }));
  return was;
}

async function start() {
  if (started) return;
  started = true;
  if (DEMO) {
    const { demoLive } = await import('./demoBajnoksag');
    demoLive().forEach((r) => map.set(r.match_id, r));
    emit();
    return;
  }
  if (!supabase) return;
  const load = async () => {
    const { data, error } = await supabase.from('cs_live').select('*').in('status', ACTIVE);
    if (error) return; // a tábla még nincs létrehozva: nincs élő állás
    map = new Map((data || []).map((r) => [r.match_id, r]));
    emit();
  };
  await load();
  supabase.channel('cs-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cs_live' }, (p) => put(p.new && Object.keys(p.new).length ? p.new : { ...p.old, status: 'torolve' }))
    .subscribe((st) => { if (st === 'SUBSCRIBED') load(); });
  // ha a lap a háttérben volt, visszatéréskor frissít
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
}

function subscribe(f) { subs.add(f); start(); return () => subs.delete(f); }
const snap = () => map;
const empty = new Map();

export function useLive() { return useSyncExternalStore(subscribe, snap, () => empty); }

export const mapName = (m) => {
  if (!m) return '';
  const n = String(m).replace(/^de_/, '');
  return n.charAt(0).toUpperCase() + n.slice(1);
};

// rövid felirat: „Élő 7:5 · Mirage” / „Szerver kész”
export function liveText(l, m) {
  if (!l) return '';
  if (l.status === 'betoltve') return 'Szerver kész, csatlakozás';
  const bo = m && m.format && m.format !== 'Bo1';
  const parts = [`${l.score1}:${l.score2}`];
  if (l.map) parts.push(mapName(l.map) + (bo ? ` (${l.map_number + 1}. pálya)` : ''));
  if (bo) parts.push(`pályák ${l.series1}–${l.series2}`);
  return parts.join(' · ');
}
