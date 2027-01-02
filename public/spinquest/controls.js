/* SpinQuest controls: Zwift controllers (Click, Play, Ride), game controllers, keyboard and touch, all turned into
   one steering value (-1 left to 1 right, for as long as you hold it) and four actions: use, store, pause, left/right taps.
   host: {cfg, save(), toast(t, s, kind), beep(f, d), act(name, button), live() -> true while riding} */
window.SQC = host => {
  const { cfg } = host, $ = s => document.querySelector(s), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), now = () => performance.now();
  cfg.ctlMap = cfg.ctlMap || {};
  const ACTIONS = [['left', 'Steer left'], ['right', 'Steer right'], ['use', 'Use item'], ['store', 'Store item'], ['pause', 'Pause']];
  /* paddles are named by the way you pull them, whichever side they are on */
  const DEF = { Left: 'left', Z: 'left', 'Paddle left': 'left', Right: 'right', A: 'right', 'Paddle right': 'right', Y: 'use', Up: 'use', Plus: 'use', 'Side right': 'use', B: 'store', Down: 'store', Minus: 'store', 'Side left': 'store' };
  const uuid = n => '0000000' + n + '-19ca-4651-86e5-fa29dcdd09d1', hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(' ');
  const list = []; let last = '', bindFor = null, union = {}, lastPress = {}, chord = 0, chordDone = false;

  /* ---------- reading the reports ---------- */
  function pb(b) { const out = []; let i = 0; const vi = () => { let v = 0, m = 1, x; do { x = b[i++]; v += (x & 127) * m; m *= 128 } while (x & 128 && i < b.length); return v };
    while (i < b.length) { const t = vi(), f = Math.floor(t / 8), w = t & 7; if (w === 0) out.push([f, vi()]); else if (w === 2) { const n = vi(); out.push([f, b.slice(i, i + n)]); i += n } else break } return out }
  const zz = v => v % 2 ? -(v + 1) / 2 : v / 2;
  const BITS = [[1, 'Left'], [2, 'Up'], [4, 'Right'], [8, 'Down'], [16, 'A'], [32, 'B'], [64, 'Y'], [128, 'Z'], [0x100, 'Minus'], [0x200, 'Minus'], [0x400, 'Side left'], [0x1000, 'Plus'], [0x2000, 'Plus'], [0x4000, 'Side right']];
  const paddle = (v, o) => { if (Math.abs(v) > 20) o[v < 0 ? 'Paddle left' : 'Paddle right'] = clamp((Math.abs(v) - 10) / 50, .3, 1) };
  function rideAnalog(b, o) { const q = pb(b), sub = q.filter(x => typeof x[1] !== 'number'); if (sub.length) return sub.forEach(x => rideAnalog(x[1], o)); const f = Object.fromEntries(q); if (f[2] !== undefined && (f[1] || 0) < 2) paddle(zz(f[2]), o) }
  /* returns {down:{button: strength}, pads:{…}|null} for a button report, or null for anything else */
  function parse(b) {
    const k = b[0], p = b.slice(1), down = {}; let pads = null;
    if (k === 0x23) { for (const [f, v] of pb(p)) { if (f === 1 && typeof v === 'number') { for (const [m, n] of BITS) if (!((v >>> 0) & m)) down[n] = 1 } else if (typeof v !== 'number') { pads = pads || {}; rideAnalog(v, pads) } } return { kind: 'ride', down, pads } }
    if (k === 0x37) { for (const [f, v] of pb(p)) if (v === 0 && (f === 1 || f === 2)) down[f === 1 ? 'Plus' : 'Minus'] = 1; return { kind: 'click', down, pads } }
    if (k === 0x07) { const q = Object.fromEntries(pb(p)), r = q[1] === 0, N = r ? ['Y', 'Z', 'A', 'B'] : ['Up', 'Left', 'Right', 'Down'];[2, 3, 4, 5].forEach((f, i) => { if (q[f] === 0) down[N[i]] = 1 }); if (q[6] === 0) down[r ? 'Side right' : 'Side left'] = 1; pads = {}; if (q[8]) paddle(zz(q[8]), pads); return { kind: 'play', down, pads } }
    return null;
  }
  function message(c, b) {
    c.got = (c.got || 0) + 1; const sig = hex(b); if (sig !== c.sig && b[0] !== 0x19 && b[0] !== 0x15) { c.sig = sig; if (!host.live()) log('< ' + sig.slice(0, 60)) }
    if (b[0] === 0xff && b[1] === 5 && b[2] === 0 && (b[3] === 0xea || b[3] === 0xfa)) return hint('Zwift has locked this pod. Use it once in the Zwift app, or use the right-hand pod here.');
    const r = parse(b); if (!r) return; c.kind = r.kind; c.down = r.down; c.at = now(); c.pads = r.pads || {}; c.padAt = c.at; sync(); /* each report is the whole picture, so a paddle it leaves out has been let go */
  }
  const clicky = c => c.kind === 'click' && !cfg.ctlMap.Plus && !cfg.ctlMap.Minus;
  const actOf = n => cfg.ctlMap[n] || DEF[n];
  /* everything held right now, over all pods. A paddle that goes quiet for 2 s is treated as let go */
  function held() { const o = {}; for (const c of list) { if (!c.on) continue; for (const n in c.down) o[n] = Math.max(o[n] || 0, c.down[n]); if (c.padAt && now() - c.padAt < 2000) for (const n in c.pads) o[n] = Math.max(o[n] || 0, c.pads[n]) } return o }
  function sync() {
    const h = held(), two = list.some(c => c.on && clicky(c) && c.down.Plus && c.down.Minus);
    /* the small Click only has + and -: one steers each way, both together use, both held stores */
    if (two && !chord) { chord = now(); chordDone = false; setTimeout(() => { if (chord && !chordDone) { chordDone = true; act('store', 'Plus and Minus held') } }, 450) } else if (!two && chord) { if (!chordDone) act('use', 'Plus and Minus'); chord = 0 }
    for (const n in h) if (!union[n]) press(n); union = h; paint();
  }
  const resolve = n => list.some(c => c.on && clicky(c) && c.down[n]) ? { Minus: 'left', Plus: 'right' }[n] : actOf(n);
  function press(n) {
    const t = now(); if (bindFor) { const a = bindFor; bindFor = null; cfg.ctlMap[n] = a; host.save(); host.beep(988, .1); hint(n + ' is now “' + ACTIONS.find(x => x[0] === a)[1] + '”.'); paint(1); return }
    hint('Last button: ' + n + '.'); if (t - (lastPress[n] || -1e9) < 120) return; lastPress[n] = t; const a = resolve(n); if (a) act(a, n);
  }
  const act = (a, n) => { flashAct(a); host.act(a, n, 'zwift') };
  function zSteer() { const h = held(); if (chord) return 0; let s = 0; for (const n in h) { const a = resolve(n); if (a === 'left') s -= h[n]; else if (a === 'right') s += h[n] } return clamp(s, -1, 1) }

  /* ---------- keyboard, touch, game controller ---------- */
  const keys = {}, touch = new Map(); let pad = { s: 0 }, padPrev = {};
  const key = (k, d) => { const s = k === 'ArrowLeft' || k === 'a' || k === 'A' ? 'l' : k === 'ArrowRight' || k === 'd' || k === 'D' ? 'r' : ''; if (!s) return false; const edge = d && !keys[s]; keys[s] = d; if (edge) host.act(s === 'l' ? 'left' : 'right', k, 'key'); return true };
  addEventListener('blur', () => { keys.l = keys.r = false; touch.clear() });
  function touchArea(el) { const side = e => { const b = el.getBoundingClientRect(); return e.clientX - b.left < b.width / 2 ? -1 : 1 }; el.style.touchAction = 'none';
    el.addEventListener('pointerdown', e => { if (!host.live()) return; touch.set(e.pointerId, { s: side(e), t: now() }); try { el.setPointerCapture(e.pointerId) } catch (x) { } }); el.addEventListener('pointermove', e => { const q = touch.get(e.pointerId); if (q && !q.up) q.s = side(e) });
    for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, e => { const q = touch.get(e.pointerId); if (q) q.up = Math.max(now(), q.t + 220) }) }
  function pollPad() { const gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(p => p && p.connected); if (!gp) { pad = { s: 0 }; return } const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), ax = gp.axes[0] || 0, s = b(14) ? -1 : b(15) ? 1 : Math.abs(ax) > .18 ? ax : 0;
    const n = { use: b(0) || b(7) || b(5), store: b(1) || b(2) || b(6) || b(4), pause: b(9), left: s < -.6, right: s > .6 }; for (const k in n) if (n[k] && !padPrev[k]) host.act(k, 'pad', 'pad'); padPrev = n; pad = { s } }
  function steer() { const t = now(); for (const [k, q] of touch) if (q.up && t > q.up) touch.delete(k); if (Object.keys(union).some(n => n.startsWith('Paddle')) && !Object.keys(held()).some(n => n.startsWith('Paddle'))) sync(); const z = zSteer(); let s = z + pad.s + (keys.l ? -1 : 0) + (keys.r ? 1 : 0); for (const q of touch.values()) s += q.s; return { v: clamp(s, -1, 1), zwift: Math.abs(z) > .05 } }

  /* ---------- connecting ---------- */
  const lines = []; function log(t) { lines.push(t); if (lines.length > 14) lines.splice(0, lines.length - 14); const e = $('#ctlLog'); if (e) { e.hidden = false; e.textContent = 'Controller log\n' + lines.join('\n') } }
  function hint(t) { if (t !== undefined) last = t; const on = list.filter(c => c.on).map(c => c.name), e = $('#ctlHint'); if (e) e.textContent = (on.length ? 'Connected: ' + on.join(', ') + '. ' : '') + (last || (on.length ? 'Press a button to test it.' : 'Click, Play or Ride. Press a button on it first to wake it up.')) }
  async function connect(all) {
    if (!navigator.bluetooth) return host.toast('Bluetooth not available here', 'Open this page in Chrome or Edge', 'bad');
    try {
      log('Opening the device list'); const sv = [uuid(1), 0xfc82], dev = await navigator.bluetooth.requestDevice(all === true ? { acceptAllDevices: true, optionalServices: sv } : { filters: [{ services: [uuid(1)] }, { services: [0xfc82] }, { manufacturerData: [{ companyIdentifier: 0x094a }] }, { namePrefix: 'Zwift' }], optionalServices: sv });
      let c = list.find(x => x.dev === dev); if (!c) { c = { dev, name: dev.name || 'Zwift controller', on: false, down: {}, pads: {} }; list.push(c); dev.addEventListener('gattserverdisconnected', () => { c.on = false; c.down = {}; c.pads = {}; sync(); log('Link closed by the controller'); hint('Controller asleep or out of range: press any button on it.'); retry(c, 0) }) }
      log('Picked ' + (dev.name || 'unnamed device')); hint('Connecting…'); await open(c); host.toast('Controller connected', c.name); host.beep(988, .12); paint(1);
    } catch (e) { for (const c of list) if (!c.dev.gatt.connected) c.on = false; log(e.name === 'NotFoundError' ? 'Nothing was picked' : 'FAILED: ' + e.name + ': ' + e.message); if (e.name !== 'NotFoundError') { host.toast('Controller connection failed', e.message, 'bad'); hint('Could not connect: ' + e.message) } else hint('') }
  }
  async function open(c) {
    const s = await c.dev.gatt.connect(); log('Bluetooth link open'); let sv = null; c.got = 0;
    for (const u of [0xfc82, uuid(1)]) { try { sv = await s.getPrimaryService(u); log('Button service found (' + (u === 0xfc82 ? 'FC82' : 'original') + ')'); break } catch (e) { } }
    if (!sv) throw new Error('this device has no Zwift controller buttons. If it is a controller, update it in the Zwift Companion app.');
    const on = async n => { const ch = await sv.getCharacteristic(uuid(n)); if (c['l' + n] !== ch) { ch.addEventListener('characteristicvaluechanged', e => message(c, new Uint8Array(e.target.value.buffer, e.target.value.byteOffset, e.target.value.byteLength))); c['l' + n] = ch } await ch.startNotifications() };
    await on(2); try { await on(4) } catch (e) { }
    c.on = true; /* before the hello: a fast controller answers straight away */
    const tx = await sv.getCharacteristic(uuid(3)), hi = new TextEncoder().encode('RideOn'), say = async b => { if (tx.properties.writeWithoutResponse && tx.writeValueWithoutResponse) await tx.writeValueWithoutResponse(b); else await tx.writeValue(b) };
    await say(hi); log('Hello sent'); await new Promise(r => setTimeout(r, 900)); if (!c.got) { await say(new Uint8Array([...hi, 2, 3])); log('No answer yet, second hello sent'); await new Promise(r => setTimeout(r, 900)) }
    log(c.got ? 'Controller answered. Press a button.' : 'Still no answer. Press a button to check.'); hint('');
  }
  async function retry(c, n) { if (n > 20 || c.on) return; await new Promise(r => setTimeout(r, 2500)); try { await open(c) } catch (e) { c.on = false; retry(c, n + 1) } }

  /* ---------- the tester and button picker on the setup screen ---------- */
  let el = null, lit = {};
  const flashAct = a => { lit[a] = now() + 260; paint(); setTimeout(paint, 280) };
  const names = a => { const o = Object.keys({ ...DEF, ...cfg.ctlMap }).filter(n => actOf(n) === a), c = list.find(c => c.on && clicky(c)); return c ? { left: 'Minus', right: 'Plus', use: 'Both together', store: 'Hold both' }[a] || 'Not set' : o.join(', ') || 'Not set' };
  function panel(e) { el = e; paint(1) }
  function paint(full) {
    if (!el) return; if (full || !el.firstChild) { el.innerHTML = '<div class="ctlbar"><i></i><b></b></div><div class="ctlrows">' + ACTIONS.map(([a, t]) => `<div data-a="${a}"><b>${t}</b><span></span><button class="btn" data-bind="${a}">Change</button></div>`).join('') + '</div><button class="btn" data-reset>Reset buttons</button>'; el.onclick = x => { const b = x.target.closest('[data-bind]'); if (b) { bindFor = bindFor === b.dataset.bind ? null : b.dataset.bind; paint() } else if (x.target.closest('[data-reset]')) { cfg.ctlMap = {}; bindFor = null; host.save(); paint() } } }
    const s = steer().v, t = now(); el.querySelector('.ctlbar b').style.left = 50 + s * 46 + '%'; el.querySelectorAll('[data-a]').forEach(r => { const a = r.dataset.a; r.classList.toggle('on', lit[a] > t || a === 'left' && s < -.05 || a === 'right' && s > .05); r.querySelector('span').textContent = bindFor === a ? 'Press a button on the controller…' : names(a); r.querySelector('button').textContent = bindFor === a ? 'Cancel' : 'Change' })
  }
  return { connect, steer, key, touchArea, pollPad, panel, paint, hint, parse, message, list, names, held, get any() { return list.some(c => c.on) } };
};
