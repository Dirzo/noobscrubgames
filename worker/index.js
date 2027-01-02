/* The small server half of SpinQuest's Strava upload. Everything else on the site stays plain static files.
   Off until two secrets exist: STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET (see tools/spinquest/NOTES.md).
   It stores nothing. The rider's Strava tokens live in their own browser, in an encrypted cookie that page scripts
   cannot read, and rides pass straight through to Strava. */
const BASE = '/spinquest/api/strava', API = 'https://www.strava.com', COOKIE = '__Secure-sq_strava', STATE = '__Secure-sq_state', MAX = 6e6;
const enc = new TextEncoder(), dec = new TextDecoder(), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const cookie = (n, v, age) => `${n}=${v}; Path=${BASE}; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const read = (q, n) => ((q.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(n + '=')) || '').slice(n.length + 1);
async function aes(env) { const k = await crypto.subtle.importKey('raw', enc.encode(env.STRAVA_CLIENT_SECRET), 'HKDF', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('spinquest'), info: enc.encode('strava cookie v1') }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) }
async function seal(env, o) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(env), enc.encode(JSON.stringify(o)))) }
async function unseal(env, s) { try { const [a, b] = s.split('.'); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(a) }, await aes(env), un64(b)))) } catch (e) { return null } }
const token = (env, p) => fetch(API + '/api/v3/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...p }) });
const keep = async (env, t) => cookie(COOKIE, await seal(env, t), 31536000);
/* a page that only tells the SpinQuest tab how it went, then closes */
const done = (ok, text, h = []) => { const r = new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>SpinQuest</title><body style="font:18px system-ui;background:#0a0d1a;color:#e8ecff;display:grid;place-items:center;height:90vh;text-align:center"><p>${text}<br><br>You can close this tab and go back to SpinQuest.</p><script>try{new BroadcastChannel('spinquest-strava').postMessage({ok:${ok}})}catch(e){}setTimeout(()=>close(),900)</script>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } }); h.forEach(c => r.headers.append('set-cookie', c)); return r };

/* a working access token, renewed when it is about to run out. Strava may hand back a new refresh token each time, so always keep the latest */
async function session(q, env) {
  const t = await unseal(env, read(q, COOKIE)); if (!t) return { gone: true }; if (t.e * 1000 > Date.now() + 300000) return { t };
  const r = await token(env, { grant_type: 'refresh_token', refresh_token: t.r }); if (!r.ok) return r.status === 400 || r.status === 401 ? { gone: true } : { busy: true };
  const j = await r.json(), n = { a: j.access_token, r: j.refresh_token, e: j.expires_at, n: t.n }; return { t: n, set: await keep(env, n) };
}
const plain = (r, t) => { const d = String(t || '').match(/duplicate of.*?(\d{5,})/i); if (d) return { done: true, duplicate: true, activity: d[1] }; return { error: r.status === 429 ? 'Strava is busy. Try again in 15 minutes.' : t ? String(t).replace(/<[^>]+>/g, '').slice(0, 200) : 'Strava did not accept the ride (' + r.status + ').' } };
const answer = (u, set) => { const h = set ? { 'set-cookie': set } : {}; if (u.activity_id) return json({ done: true, activity: String(u.activity_id) }, 200, h); if (u.error) return json(plain({ status: 200 }, u.error), 200, h); return json({ id: String(u.id_str || u.id) }, 200, h) };

async function api(q, env, url) {
  const p = url.pathname.slice(BASE.length), on = !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);
  if (p === '/status') { if (!on) return json({ on: false }); const t = await unseal(env, read(q, COOKIE)); return json({ on: true, name: t ? t.n || 'your account' : null }) }
  if (!on) return json({ error: 'Strava upload is not set up.' }, 404);
  if (q.method === 'POST' && q.headers.get('origin') !== url.origin) return json({ error: 'Wrong origin.' }, 403);
  if (p === '/login' && q.method === 'GET') {
    const state = b64(crypto.getRandomValues(new Uint8Array(18))), mobile = /Android|iPhone|iPad/.test(q.headers.get('user-agent') || '');
    const to = API + (mobile ? '/oauth/mobile/authorize?' : '/oauth/authorize?') + new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, redirect_uri: url.origin + BASE + '/callback', response_type: 'code', approval_prompt: 'auto', scope: 'activity:write', state });
    return new Response(null, { status: 302, headers: { location: to, 'set-cookie': cookie(STATE, state, 600), 'cache-control': 'no-store' } });
  }
  if (p === '/callback' && q.method === 'GET') {
    const s = url.searchParams, want = read(q, STATE), clear = cookie(STATE, '', 0); if (!want || s.get('state') !== want) return done(false, 'That sign-in link has expired.', [clear]);
    if (s.get('error') || !s.get('code')) return done(false, 'Strava was not connected.', [clear]); if (!(s.get('scope') || '').includes('activity:write')) return done(false, 'SpinQuest needs the “upload activities” box ticked.', [clear]);
    const r = await token(env, { grant_type: 'authorization_code', code: s.get('code') }); if (!r.ok) return done(false, 'Strava did not finish the sign-in.', [clear]); const j = await r.json(), a = j.athlete || {};
    return done(true, 'Connected to Strava.', [clear, await keep(env, { a: j.access_token, r: j.refresh_token, e: j.expires_at, n: String(a.firstname || '').slice(0, 40) })]);
  }
  if (p === '/logout' && q.method === 'POST') { const t = await unseal(env, read(q, COOKIE)); if (t) await fetch(API + '/oauth/deauthorize', { method: 'POST', headers: { authorization: 'Bearer ' + t.a } }).catch(() => { }); return json({ ok: true }, 200, { 'set-cookie': cookie(COOKIE, '', 0) }) }
  const check = p.match(/^\/upload\/(\d+)$/); if (!(check && q.method === 'GET') && !(p === '/upload' && q.method === 'POST')) return json({ error: 'Not found.' }, 404);
  let body; if (!check) { if (+q.headers.get('content-length') > MAX) return json({ error: 'That ride file is too big.' }, 413); body = await q.formData().catch(() => null); const f = body && body.get('file'); if (!f || typeof f === 'string' || f.size > MAX || f.size < 200) return json({ error: 'No ride file arrived.' }, 400) }
  const s = await session(q, env); if (s.gone) return json({ error: 'Connect Strava again.', login: true }, 401, { 'set-cookie': cookie(COOKIE, '', 0) }); if (s.busy) return json({ error: 'Strava is not answering. Try again in a minute.' }, 502);
  const auth = { authorization: 'Bearer ' + s.t.a }; let r;
  if (check) r = await fetch(API + '/api/v3/uploads/' + check[1], { headers: auth });
  else { const o = new FormData(), txt = (k, n) => String(body.get(k) || '').slice(0, n); o.set('file', body.get('file'), 'ride.tcx'); o.set('data_type', 'tcx'); o.set('name', txt('name', 120) || 'SpinQuest ride'); o.set('description', txt('description', 2000)); o.set('trainer', '1'); o.set('sport_type', 'VirtualRide'); o.set('external_id', 'spinquest-' + txt('key', 40).replace(/\W/g, '')); r = await fetch(API + '/api/v3/uploads', { method: 'POST', headers: auth, body: o }) }
  const j = await r.json().catch(() => ({})); if (r.status === 401) return json({ error: 'Connect Strava again.', login: true }, 401, { 'set-cookie': cookie(COOKIE, '', 0) });
  if (!r.ok && !j.error) return json(plain(r, j.message), 200, s.set ? { 'set-cookie': s.set } : {}); return answer(j, s.set);
}
export default { async fetch(q, env) { const url = new URL(q.url); if (!url.pathname.startsWith(BASE + '/')) return env.ASSETS.fetch(q); try { return await api(q, env, url) } catch (e) { return json({ error: 'Something went wrong. Save the ride file instead.' }, 500) } } };
