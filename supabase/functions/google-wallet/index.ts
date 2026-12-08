// Mechwart belépő → Google Wallet
// Supabase Edge Function. Hívás: GET /functions/v1/google-wallet?k=<belépőkód>
// A belépő adataiból aláírt „Mentés a Google Wallet-be” linket készít, és átirányít rá.
//
// Titkok (Supabase → Edge Functions → Secrets):
//   GW_ISSUER_ID   a Google Pay & Wallet Console kiállítói azonosítója (számsor)
//   GW_SA_JSON     a Google Cloud szolgáltatásfiók kulcsa (a letöltött JSON fájl teljes tartalma)
//   SITE_URL       (nem kötelező) alapértelmezés: https://mechwartesport.xyz
// A SUPABASE_URL és a SUPABASE_ANON_KEY-t a Supabase magától adja.
// Beállításnál a „Verify JWT” (Enforce JWT verification) legyen KIKAPCSOLVA, mert sima linkként nyílik meg.

const KINDS: Record<string, string> = { jatekos: 'Játékos', szervezo: 'Szervező', nezo: 'Néző' };

const page = (msg: string, status = 400) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mechwart belépő</title>
<body style="background:#050915;color:#f5f6f8;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px">
<div><h1 style="font-size:22px">Google Wallet</h1><p style="color:#c5cddc;max-width:420px;line-height:1.5">${msg}</p></div></body>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function sign(payload: unknown, pem: string) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

const when = (iso: string | null) => {
  if (!iso) return 'Hamarosan';
  return new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
};
const L = (value: string) => ({ defaultValue: { language: 'hu', value } });

Deno.serve(async (req) => {
  const code = new URL(req.url).searchParams.get('k') || '';
  if (!/^[0-9a-f]{32}$/.test(code)) return page('Hibás belépőlink.');

  const issuer = Deno.env.get('GW_ISSUER_ID');
  const saRaw = Deno.env.get('GW_SA_JSON');
  if (!issuer || !saRaw) return page('A Google Wallet még nincs beállítva. A belépőt addig képként mentsd el, vagy mutasd fel a linket.', 503);
  const sa = JSON.parse(saRaw);
  const site = (Deno.env.get('SITE_URL') || 'https://mechwartesport.xyz').replace(/\/$/, '');

  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/ticket_by_code`, {
    method: 'POST',
    headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY')!, 'content-type': 'application/json' },
    body: JSON.stringify({ p_code: code }),
  });
  const rows = r.ok ? await r.json() : [];
  const t = rows && rows[0];
  if (!t) return page('Ilyen belépő nincs.', 404);
  if (t.revoked) return page('Ezt a belépőt visszavonták.', 410);

  const no = '#' + String(t.no).padStart(4, '0');
  const classId = `${issuer}.mechwart_belepo`;
  const fields = [
    { id: 'rendezveny', header: 'Rendezvény', body: t.event_title || '' },
    { id: 'helyszin', header: 'Helyszín', body: t.venue || '–' },
    { id: 'idopont', header: 'Időpont', body: when(t.starts_at) },
    { id: 'belepo', header: 'Belépő', body: no },
  ];
  if (t.team) fields.splice(1, 0, { id: 'csapat', header: 'Csapat', body: t.team });

  const object = {
    id: `${issuer}.${code}`,
    classId,
    state: 'ACTIVE',
    cardTitle: L('Mechwart Esport Bajnokság'),
    subheader: L(KINDS[t.kind] || 'Belépő'),
    header: L(t.name),
    hexBackgroundColor: '#0d1a34',
    logo: { sourceUri: { uri: `${site}/logok/gepipari.png` }, contentDescription: L('Mechwart') },
    textModulesData: fields,
    barcode: { type: 'QR_CODE', value: `${site}/belepo/?k=${code}`, alternateText: no },
  };

  const jwt = await sign({
    iss: sa.client_email,
    aud: 'google',
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    origins: [site],
    payload: { genericClasses: [{ id: classId }], genericObjects: [object] },
  }, sa.private_key);

  return Response.redirect(`https://pay.google.com/gp/v/save/${jwt}`, 302);
});
