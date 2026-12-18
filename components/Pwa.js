'use client';
import { useEffect } from 'react';
import { asset } from '../lib/supabase';

// a service worker regisztrálása (értesítések, telepíthető app)
export default function Pwa() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register(asset('/sw.js'), { scope: asset('/') }).catch(() => {});
  }, []);
  return null;
}
