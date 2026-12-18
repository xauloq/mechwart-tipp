// Mechwart – push-értesítés az egyeztető chat új üzeneteiről
// Supabase Edge Function, neve: ertesito   (Verify JWT: KIKAPCSOLVA – a hívást a titkos kulcs védi)
//
//  POST  fejléc: x-cron-secret   { "message_id": "<uuid>" }
//        az adatbázis triggere hívja minden új üzenetnél (pg_net). Megkeresi a meccs két kapitányát és a
//        szervezőket, és mindegyik feliratkozott eszközére küld egy értesítést (a szerző kivételével).
//
// Titkok (Supabase → Edge Functions → Secrets):
//   ERTESITO_SECRET     tetszőleges hosszú véletlen szöveg; ugyanez kerül a private.app_config táblába
//   VAPID_PUBLIC_KEY    a webes push nyilvános kulcsa (ugyanez a NEXT_PUBLIC_VAPID_PUBLIC_KEY a Vercelen)
//   VAPID_PRIVATE_KEY   a titkos párja
//   VAPID_SUBJECT       mailto:<a szervezők e-mail-címe>
import webpush from 'npm:web-push@3.6.7';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SECRET = Deno.env.get('ERTESITO_SECRET') || '';
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@mechwartesport.xyz', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', ...(init.headers || {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`DB ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const q = (v: string) => encodeURIComponent(v);
const fmt = (d: string) => new Date(d).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST kell' }, 405);
  if (!SECRET || req.headers.get('x-cron-secret') !== SECRET) return json({ error: 'nincs jogosultság' }, 401);
  try {
    const { message_id } = await req.json();
    const [msg] = await db(`match_messages?id=eq.${message_id}&select=*`);
    if (!msg) return json({ ok: true, skip: 'nincs üzenet' });
    const [m] = await db(`matches?id=eq.${encodeURIComponent(msg.match_id)}&select=id,game,team1,team2,kickoff`);
    if (!m) return json({ ok: true, skip: 'nincs meccs' });

    // címzettek: szervezők + a két csapat kapitánya (ha nincs kapitány megadva: a csapat nevezett tagjai)
    const admins: { user_id: string }[] = await db('admins?select=user_id');
    const names = new Set<string>();
    for (const team of [m.team1, m.team2]) {
      const caps: { discord: string }[] = await db(`captains?game=eq.${m.game}&team=eq.${q(team)}&select=discord`);
      const list = caps.length ? caps : await db(`team_members?game=eq.${m.game}&team=eq.${q(team)}&select=discord`);
      list.forEach((c: { discord: string }) => names.add(c.discord.toLowerCase()));
    }
    const ids = new Set(admins.map((a) => a.user_id));
    if (names.size) {
      const inList = [...names].map((n) => `"${n.replace(/"/g, '\\"')}"`).join(',');
      const ps: { id: string }[] = await db(`profiles?or=(username.in.(${encodeURIComponent(inList)}),display_name.in.(${encodeURIComponent(inList)}))&select=id`);
      ps.forEach((p) => ids.add(p.id));
    }
    if (msg.author) ids.delete(msg.author);
    if (!ids.size) return json({ ok: true, sent: 0 });

    const subs: { endpoint: string; p256dh: string; auth: string }[] =
      await db(`push_subscriptions?user_id=in.(${[...ids].join(',')})&select=endpoint,p256dh,auth`);
    if (!subs.length) return json({ ok: true, sent: 0 });

    let who = 'Szervező';
    if (msg.author) {
      const [p] = await db(`profiles?id=eq.${msg.author}&select=display_name,username`);
      who = p?.display_name || p?.username || who;
    }
    const vs = `${m.team1} – ${m.team2}`;
    let body = '';
    if (msg.kind === 'proposal') body = `${who} új időpontot javasolt: ${(msg.slots || []).map(fmt).join(' · ')}`;
    else if (msg.kind === 'system') body = `${who} ${msg.body}`;
    else body = `${who}: ${String(msg.body || '').slice(0, 140)}`;
    const payload = JSON.stringify({ title: vs, body, tag: `egy-${m.id}`, url: `/egyeztetes/#${encodeURIComponent(m.id)}` });

    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db(`push_subscriptions?endpoint=eq.${q(s.endpoint)}`, { method: 'DELETE' });
      }
    }));
    return json({ ok: true, sent });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
