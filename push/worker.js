// Prayer Journal — reminder server (Cloudflare Worker)
//
// Sends a quiet, payload-free web push at the times each device chose. The app's
// service worker turns it into "✦ Return to your line." Nothing you write is sent
// here: each record is only a device's push address, its reminder times, days and
// time zone. Setup steps are in push/README.md.
//
// Bindings (set in the Cloudflare dashboard or wrangler.toml):
//   SUBS        KV namespace — holds "subs" (all devices) and "vapid" (the keys)
//   APP_ORIGIN  e.g. https://arti47.github.io — the only site allowed to call this
// Cron trigger: "* * * * *" (every minute).

const MAX_SUBS = 500;
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = env.APP_ORIGIN && origin === env.APP_ORIGIN;
    const cors = allowed ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' } : {};
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (!allowed) return json({ error: 'origin' }, 403);

    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    try {
      if (req.method === 'GET' && path === '/key') {
        const v = await vapid(env);
        return json({ key: v.pub });
      }
      if (req.method === 'POST' && path === '/subscribe') {
        const b = await req.json();
        const rec = cleanRecord(b);
        if (!rec) return json({ error: 'bad request' }, 400);
        const subs = await loadSubs(env);
        if (!subs[rec.endpoint] && Object.keys(subs).length >= MAX_SUBS) return json({ error: 'full' }, 507);
        subs[rec.endpoint] = rec;
        await env.SUBS.put('subs', JSON.stringify(subs));
        return json({ ok: true });
      }
      if (req.method === 'POST' && path === '/unsubscribe') {
        const b = await req.json();
        const subs = await loadSubs(env);
        if (b && typeof b.endpoint === 'string' && subs[b.endpoint]) {
          delete subs[b.endpoint];
          await env.SUBS.put('subs', JSON.stringify(subs));
        }
        return json({ ok: true });
      }
      if (req.method === 'POST' && path === '/test') {
        const b = await req.json();
        const subs = await loadSubs(env);
        const rec = b && subs[b.endpoint];
        if (!rec) return json({ error: 'not subscribed' }, 404);
        const status = await sendPush(env, rec.endpoint);
        return json({ ok: status >= 200 && status < 300, status });
      }
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: 'server' }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runDue(env, new Date(event.scheduledTime || Date.now())));
  }
};

// ── Records ──
function cleanRecord(b) {
  if (!b || typeof b.endpoint !== 'string') return null;
  let u; try { u = new URL(b.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname) || b.endpoint.length > 1000) return null;
  const times = Array.isArray(b.times) ? [...new Set(b.times.filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].slice(0, 3) : [];
  const days = Array.isArray(b.days) ? [...new Set(b.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  let tz = typeof b.tz === 'string' ? b.tz : 'UTC';
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch (e) { tz = 'UTC'; }
  if (!times.length || !days.length) return null;
  return { endpoint: b.endpoint, times, days, tz };
}
async function loadSubs(env) {
  const raw = await env.SUBS.get('subs');
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}

// Local time and weekday (0 = Sunday) for a record, at a given instant.
function localNow(tz, date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(date);
  const get = t => (parts.find(p => p.type === t) || {}).value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { hm: `${get('hour')}:${get('minute')}`, day };
}
function isDue(rec, date) {
  const n = localNow(rec.tz, date);
  return rec.days.includes(n.day) && rec.times.includes(n.hm);
}

async function runDue(env, date) {
  const subs = await loadSubs(env);
  let changed = false;
  for (const rec of Object.values(subs)) {
    if (!isDue(rec, date)) continue;
    const status = await sendPush(env, rec.endpoint).catch(() => 0);
    if (status === 404 || status === 410) { delete subs[rec.endpoint]; changed = true; }   // device unsubscribed
  }
  if (changed) await env.SUBS.put('subs', JSON.stringify(subs));
}

// ── Web push (no payload, so no encryption — only the VAPID signature) ──
async function vapid(env) {
  const raw = await env.SUBS.get('vapid');
  if (raw) return JSON.parse(raw);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const pub = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
  const v = { jwk, pub };
  await env.SUBS.put('vapid', JSON.stringify(v));
  return v;
}
async function vapidHeader(env, endpoint) {
  const v = await vapid(env);
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.APP_ORIGIN })}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)));
  return `vapid t=${unsigned}.${b64url(sig)}, k=${v.pub}`;
}
async function sendPush(env, endpoint) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Authorization': await vapidHeader(env, endpoint), 'TTL': '1800', 'Urgency': 'normal', 'Content-Length': '0' }
  });
  return res.status;
}
function b64url(bytes) {
  let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// For tests (ignored by Cloudflare).
export const _test = { cleanRecord, localNow, isDue, vapidHeader, vapid, runDue };
