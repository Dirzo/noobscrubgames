/* SpinQuest race rules: steering, items, bikes, rivals, scoring. No drawing and no page access, so tests can run
   whole races in Node. Everything here is the game world. The recorded ride never reads any of it.
   env: {phys(body, watts, grade, dt), weight(), msg(text, colour, secs), snd(name), xp(n), flash(colour, amount)} */
window.SQR = (() => {
  const { BIKES, hash, clamp, smooth } = window.SQT;
  const WARP = 10, RACE_T = 180, LOBBY_T = 60, FIELD_M = 1.19, EDGE = .03, MAXCOIN = 10;
  const ITEMS = {
    turbo: { n: 'Turbo', c: '#ffb020', t: 'Big burst of speed' },
    over: { n: 'Overdrive', c: '#ff4d6d', t: 'Your watts count 25% extra for 10 s' },
    feather: { n: 'Feather', c: '#8cf5e6', t: 'Hills go flat for 15 s' },
    shield: { n: 'Shield', c: '#4da3ff', t: 'Blocks the next hit' },
    seeker: { n: 'Seeker', c: '#ff5ca8', t: 'Chases the racer ahead' },
    pulse: { n: 'Pulse', c: '#b06bff', t: 'Zaps everyone close by' },
    slick: { n: 'Slick', c: '#2fd17a', t: 'Drops a trap behind you' },
    storm: { n: 'Storm', c: '#ffe14d', t: 'Slows everyone ahead' },
    jersey: { n: 'Yellow Jersey', c: '#ffd23f', t: 'Untouchable and faster for 7 s' } };
  const RIVALS = [['Kestrel', '#ff5ca8', .08], ['Bolt', '#ffd23f', .055], ['Juno', '#7bd6ff', .035], ['Dex', '#ff8a3d', 0], ['Mirage', '#b06bff', -.03], ['Tank', '#ff4d6d', -.05], ['Pogo', '#9be15d', -.08]];
  const CLASSES = [['Chill', '#7bd6ff', .84], ['Even', '#5cf2c4', .98], ['Fast', '#ff8a3d', 1.12]];
  const PTS = [0, 15, 12, 10, 8, 6, 4, 2, 1], ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const roll = pos => pick(pos <= 2 ? ['slick', 'slick', 'shield', 'shield', 'pulse', 'feather', 'turbo'] : pos <= 5 ? ['turbo', 'turbo', 'over', 'feather', 'shield', 'seeker', 'seeker', 'pulse', 'slick'] : ['turbo', 'turbo', 'turbo', 'over', 'over', 'seeker', 'seeker', 'feather', 'storm', 'pulse', 'jersey', 'jersey']);
  const bikeOf = q => BIKES.find(b => b.id === q.bike) || BIKES[0];
  const TIMERS = ['turboT', 'padT', 'driftT', 'hitT', 'stormT', 'shieldT', 'featherT', 'overT', 'jerseyT', 'invT', 'trickT', 'shellCd'];
  const fresh = () => ({ m: 1, x: 0, tx: 0, st: 0, hand: null, pocket: null, itemT: 0, coins: 0, driftC: 0, driftS: 0, charge: 0, trick: 0, off: false, aimT: 0, rv: 0, ...Object.fromEntries(TIMERS.map(k => [k, 0])) });
  const racer = (name, col, f, bike) => ({ name, col, f, bike, pts: 0, b: { d: 0, v: 0 }, d: 0, P: 0, C: 85, cA: 85, avg: 0, Ps: 0, Pm: 0, crank: Math.random() * 6, ph: Math.random() * 9, pos: 1, draft: false, ...fresh() });
  const rank = g => { g.rank = [...g.all].sort((a, b) => b.d - a.d); g.rank.forEach((q, i) => q.pos = i + 1) };
  const crossed = (c, s, a, b) => Math.floor((a - s) / c.len) !== Math.floor((b - s) / c.len);

  /* things are binned by where they are on the lap, so each racer only checks the few it could touch */
  const BIN = 60;
  function near(c, k, a, b, f) { const key = k + 'Bins'; let m = c[key]; if (!m) { m = c[key] = []; c[k].forEach((o, i) => (m[Math.floor(o.s / BIN)] = m[Math.floor(o.s / BIN)] || []).push([o, i])) } const n = Math.ceil(c.len / BIN), i0 = Math.floor(c.mod(a) / BIN), i1 = Math.floor(c.mod(b) / BIN); for (let i = i0, j = 0; j < n; i = (i + 1) % n, j++) { if (m[i]) for (const [o, q] of m[i]) f(o, q); if (i === i1) break } }

  function create(env, bike) {
    const me = racer('You', '#12b98c', 0, bike); me.me = true;
    const ids = BIKES.map(b => b.id).sort(() => Math.random() - .5), all = [me, ...RIVALS.map((a, i) => racer(...a, ids[i % ids.length]))];
    const g = { env, me, all, course: null, time: 0, t: 0, phase: 'lobby', shots: [], slicks: [], fx: [], taken: {}, coinT: [], shake: 0, flash: 0, flashC: '#fff', used: {}, hits: 0, coinsGot: 0, tricks: 0, minis: 0, wsum: 0, wT: 0, mode: 'auto', manT: 0, rank: [] }; rank(g); return g;
  }
  /* line up for a race: points leader at the back, you behind anyone level with you */
  function start(g, course, wkg, v) {
    Object.assign(g, { course, fieldWkg: wkg, shots: [], slicks: [], fx: [], taken: {}, coinT: [], wsum: 0, wT: 0, manT: 0, shake: 0 });
    const W = g.env.weight(); [...g.all].sort((a, b) => a.pts - b.pts || (a.me ? 1 : -1)).forEach((q, i) => { Object.assign(q, fresh(), { d: 62 - i * 7, x: (i % 2 ? 1 : -1) * (i % 4 < 2 ? 2.2 : 5.5), invT: 3, avg: wkg * W, Ps: wkg * W, Pm: wkg * W }); q.tx = q.x; q.b.v = Math.max(5, v) });
    g.all.forEach(q => q.d0 = q.d); rank(g);
  }
  const avgW = g => g.wT > 5 ? g.wsum / g.wT : Math.max(60, g.me.Ps);

  function hit(g, q, by, what, short) {
    if (q.invT > 0) return false; const e = g.env;
    if (q.jerseyT > 0) return false;
    if (q.shieldT > 0) { q.shieldT = 0; q.invT = 1; if (q.me) { e.msg('SHIELD BLOCKED IT', '#4da3ff'); e.snd('block') } return false }
    q.hitL = q.hitT = short ? 1.1 : 1.9; q.invT = short ? 3 : 5; q.turboT = q.driftC = 0; q.coins = Math.max(0, q.coins - 3);
    if (q.me) { g.shake = .5; e.flash('#ff4d6d', .35); e.msg(by && by !== q ? by.name + ': ' + what + ' hit you' : what + '!', '#ff8a9c'); e.snd('hit') }
    else if (by && by.me) { e.msg(what + ' hit ' + q.name + '!', '#5cf2c4'); e.xp(5); g.hits++; e.snd('score') }
    return true;
  }
  const canTrick = (g, q) => g.course.hop(q.d) > .4 && !q.trick && q.hitT <= 0;
  function trick(g, q) { q.trick = 1; q.trickT = .7; if (q.me) { g.tricks++; g.env.msg('TRICK!', '#ffd23f', .9); g.env.snd('trick') } }
  /* USE: fire what is in your hand, or the pocket if your hand is empty. In the air it does a trick instead */
  function use(g, q) {
    if (g.phase !== 'race') return false; if (canTrick(g, q)) { trick(g, q); return true }
    let k = q.hand; if (k) q.hand = null; else if (k = q.pocket) q.pocket = null; else { if (q.me) { g.env.msg('NO ITEM YET', '#c5cbe8', .8); g.env.snd('no') } return false }
    fire(g, q, k); return true;
  }
  /* STORE: hand to pocket, swap if both are full, or bring the pocket item back */
  function store(g, q) {
    if (g.phase !== 'race') return false; if (canTrick(g, q)) { trick(g, q); return true }
    if (!q.hand && !q.pocket) { if (q.me) { g.env.msg('NOTHING TO STORE', '#c5cbe8', .8); g.env.snd('no') } return false }
    const a = q.hand; q.hand = q.pocket; q.pocket = a; if (q.me) { g.env.snd('store'); g.env.msg(a ? q.hand ? 'SWAPPED' : ITEMS[a].n.toUpperCase() + ' STORED' : ITEMS[q.hand].n.toUpperCase() + ' READY', ITEMS[a || q.hand].c, .9) } return true;
  }
  function fire(g, q, k) {
    const e = g.env; if (q.me) { g.used[k] = (g.used[k] || 0) + 1; e.snd('fire') }
    if (k === 'turbo') q.turboT = 4; else if (k === 'over') q.overT = 10; else if (k === 'feather') q.featherT = 15; else if (k === 'shield') q.shieldT = 25; else if (k === 'jersey') q.jerseyT = 7;
    else if (k === 'slick') g.slicks.push({ d: q.d - 14, x: q.x, by: q });
    else if (k === 'seeker') { const to = g.rank[q.pos - 2]; if (!to) { q.turboT = 2; if (q.me) e.msg('Nobody ahead: mini turbo', '#ffb020'); return }
      g.shots.push({ by: q, to, d: q.d + 6, x: q.x, t: 0, T: clamp((to.d - q.d) / 130, 3, 6), d0: q.d + 6, base: to.me ? avgW(g) : 0, peak: 0 }); if (to.me) { e.msg('SEEKER INCOMING: SPRINT TO DODGE!', '#ffd23f', 3); e.snd('warn') } }
    else if (k === 'pulse') { g.fx.push({ d: q.d, x: q.x, t: 0 }); for (const o of g.all) if (o !== q && Math.abs(o.d - q.d) < 160) hit(g, o, q, 'Pulse') }
    else if (k === 'storm') { e.flash('#ffe14d', .5); for (const o of g.all) if (o.d > q.d && o.jerseyT <= 0) { if (o.shieldT > 0) o.shieldT = 0; else o.stormT = 5 } if (!q.me && g.me.d > q.d) e.msg(q.name + ' called a storm', '#ffe14d') }
    if (q.me) e.msg(k === 'seeker' ? 'SEEKER AWAY' : ITEMS[k].n.toUpperCase() + '!', ITEMS[k].c, 1);
  }

  /* what is worth steering for, sorted out once per course */
  function feats(c) { if (c.feats) return c.feats; const f = []; for (const s of new Set(c.boxes.map(b => b.s))) f.push({ k: 'box', s, xs: c.boxes.filter(b => b.s === s).map(b => b.x) }); c.pads.forEach(p => f.push({ k: 'pad', s: p.s, xs: [p.x] })); c.coins.forEach((p, i) => { if (i % 3 === 0) f.push({ k: 'coin', s: p.s, xs: [p.x] }) }); f.forEach((q, i) => q.i = i); return c.feats = f }
  /* auto-steer and rivals: decent, not perfect, so steering yourself pays off */
  const SKILL = { box: .85, pad: .55, coin: .5 };
  function aim(g, q, dt) {
    if ((q.aimT -= dt) > 0) return; q.aimT = .3 + Math.random() * .25; const c = g.course, s = c.mod(q.d), lap = Math.floor(q.d / c.len); let best = null, r0 = 190;
    const sp = c.splits.find(([a, b]) => s > a - 110 && s < b + 20), side = sp ? (s > sp[0] - 45 && Math.abs(q.x) > .5 ? Math.sign(q.x) : hash(lap * 3.1 + q.ph) > .5 ? 1 : -1) : 0;
    for (const f of feats(c)) { const r = c.mod(f.s - s); if (r < 14 || r > r0 || f.k === 'box' && q.hand) continue; if (hash(f.i * 1.7 + lap * 9.1 + q.ph) > SKILL[f.k]) continue; const xs = side && r < 130 ? f.xs.filter(x => x * side > 1) : f.xs; if (!xs.length) continue; best = xs[Math.floor(hash(f.i + q.ph * 3 + lap) * xs.length)]; r0 = r }
    let t = best !== null ? best : side ? side * 8 : clamp(q.tx, -6, 6) * .9; if (side && t * side < 3) t = side * 8;
    for (const h of c.hazards) { const r = c.mod(h.s - s); if (r < 4 || r > 120 || hash(h.s + lap + q.ph) > .8) continue; const hx = c.hazX(h, g.time + r / Math.max(40, q.rv)); if (Math.abs(t - hx) < 3.4) t = hx + (hx > 0 ? -4.8 : 4.8) }
    q.tx = t;
  }

  function move(g, q, P, dt, inp, hold) {
    const c = g.course, e = g.env, bk = bikeOf(q), slow = bk.boost ? .77 : 1;
    for (const k of TIMERS) q[k] = Math.max(0, q[k] - dt * (k === 'turboT' || k === 'padT' ? slow : 1));
    const i0 = c.iAt(q.d); let gr = c.gr[i0] / 100; if (q.featherT > 0 && gr > 0) gr = 0; if (bk.climb && gr > 0) gr *= 1 - bk.climb * q.charge;
    q.draft = g.all.some(o => o !== q && o.d - q.d > 6 && o.d - q.d < 80 && Math.abs(o.x - q.x) < 3);
    q.P = P; q.Ps += (P - q.Ps) * Math.min(1, dt * 3); q.Pm += (P - q.Pm) * Math.min(1, dt * .8);
    e.phys(q.b, P * (q.overT > 0 ? 1.25 : 1) * (q.draft ? 1.08 : 1), gr, dt * 3); /* x3: the game bike answers three times faster than a real one */
    q.sens = clamp(Math.pow(Math.max(1, q.Ps) / (g.fieldWkg * e.weight()), .2), .6, 1.25);
    const t = ((q.hitT > 0 ? .42 : 1) + (q.turboT > 0 ? .45 : 0) + (q.jerseyT > 0 ? .25 : 0) + (q.padT > 0 ? .3 : 0) + (q.driftT > 0 ? .24 : 0) + bk.max * q.charge + (q.me ? 0 : EDGE) + q.coins * .004) * (q.stormT > 0 ? .8 : 1) * (q.off ? .8 : 1);
    q.m += (t - q.m) * Math.min(1, dt * 5); q.rv = q.b.v * WARP * q.m * q.sens; const d0 = q.d; q.d += q.rv * dt;
    /* steering: hold to turn. Bends push you wide unless the assist is holding the line for you */
    const cv = c.cv[i0], hw = c.hw[i0], air = c.air(q.d); q.st += ((q.hitT > 0 ? 0 : inp) - q.st) * Math.min(1, dt * 9);
    q.x += (q.st * 12.5 * bk.hand * clamp(.55 + q.rv / 200, .55, 1.1) - (hold || air ? 0 : cv * q.rv * 3.1)) * dt;
    const isl = c.island[i0]; if (isl > 0 && !air && Math.abs(q.x) < isl + 1.1) q.x += (q.x >= 0 ? 1 : -1) * Math.min(isl + 1.1 - Math.abs(q.x), 26 * dt);
    for (const o of g.all) if (o !== q && Math.abs(o.d - q.d) < 3.2 && Math.abs(o.x - q.x) < 1.7) { q.x += (q.x >= o.x ? 1 : -1) * 4 * dt; if (q.jerseyT > 0) hit(g, o, q, 'Yellow Jersey', 1) }
    q.x = clamp(q.x, -hw - .5, hw + .5); q.off = !air && Math.abs(q.x) > hw - .35;
    /* corner boost: hold the turn through a bend, let go for a mini turbo */
    const into = Math.abs(inp) > .45 && inp * cv > 0 && Math.abs(cv) > .0042 && q.hitT <= 0 && !air && !q.auto;
    if (into) { q.driftC += dt * 1.8 * Math.min(1, Math.abs(cv) * 130 + .35); q.driftS = .18 } else if (q.driftC > 0 && (q.driftS -= dt) <= 0) { const big = q.driftC > 2.2; if (q.driftC > 1) { q.driftT = (big ? 1.9 : 1) * (bk.drift ? 2 : 1); if (q.me) { g.minis++; e.msg(big ? 'SUPER CORNER BOOST' : 'CORNER BOOST', big ? '#ffb020' : '#4dc8ff', .8); e.snd('pad') } } q.driftC = 0 }
    if (q.trick && !air && c.hop(q.d) <= 0) { q.trick = 0; q.padT = Math.max(q.padT, 1.3); if (q.me) e.snd('pad') }
    /* things on the road */
    near(c, 'boxes', d0, q.d, (b, i) => { if (!crossed(c, b.s, d0, q.d) || Math.abs(q.x - b.x) > 2.15 || g.taken['b' + i] > g.time || q.hand) return; if (!q.me && Math.random() < .35) return; g.taken['b' + i] = g.time + 2.5; q.hand = roll(q.pos); q.itemT = 2 + Math.random() * 9; if (q.me) { e.snd('box'); e.msg(ITEMS[q.hand].n.toUpperCase(), ITEMS[q.hand].c, 1) } });
    near(c, 'pads', d0, q.d, p => { if (crossed(c, p.s, d0, q.d) && Math.abs(q.x - p.x) < 2.6) { q.padT = 1.6; if (q.me) e.snd('pad') } });
    if (q.me) near(c, 'coins', d0, q.d, (p, i) => { if (crossed(c, p.s, d0, q.d) && Math.abs(q.x - p.x) < 1.9 && !(g.coinT[i] > g.time)) { g.coinT[i] = g.time + 12; g.coinsGot++; if (q.coins < MAXCOIN) q.coins++; e.snd('coin') } }); else if (q.coins < MAXCOIN && Math.random() < dt / 2.5) q.coins++;
    for (const h of c.hazards) if (crossed(c, h.s, d0, q.d) && !air && Math.abs(q.x - c.hazX(h, g.time)) < 2.2) hit(g, q, null, HAZ[c.hazard] || 'Crash', 1);
    for (let i = g.slicks.length - 1; i >= 0; i--) { const s = g.slicks[i]; if (d0 < s.d && q.d >= s.d && Math.abs(q.x - s.x) < 2.3) { hit(g, q, s.by, 'Slick'); g.slicks.splice(i, 1) } }
  }
  const HAZ = { crab: 'Crab attack', gumball: 'Gumball', ghost: 'Boo', fireball: 'Fireball', snowball: 'Snowball', drone: 'Drone', bird: 'Bird strike', asteroid: 'Asteroid' };

  /* your bike charges from how you actually pedal */
  function charge(g, q, P, C, dt) {
    const bk = bikeOf(q), k = Math.min(1, dt / Math.min(30, 4 + g.wT)); q.avg += (P - q.avg) * k; q.cA += (C - q.cA) * Math.min(1, dt / 6);
    const was = q.charge; q.rate = bk.step({ P, Ps: q.Pm, avg: q.avg, C, cAvg: q.cA, gr: g.course.gr[g.course.iAt(q.d)] }); q.charge = clamp(q.charge + q.rate * dt * (bk.boost && !(q.turboT > 0 || q.padT > 0) && q.rate > 0 ? .25 : 1), 0, 1);
    if (q.charge >= 1 && was < 1) { g.env.snd('full'); g.env.msg(bk.name.toUpperCase() + ' CHARGED', bk.c, .9) }
    if (bk.shell && q.charge >= 1 && q.shieldT <= 0 && q.shellCd <= 0) { q.shieldT = 20; q.shellCd = 32; g.env.msg('SHELL SHIELD', '#4da3ff', 1); g.env.snd('block') }
  }
  /* one moment of racing. inp: -1 left to 1 right, straight from your hands. Real seconds throughout */
  function step(g, dt, P, C, inp) {
    const me = g.me; g.wsum += P * dt; g.wT += dt; charge(g, me, P, C, dt);
    let turn = inp, hold = g.mode !== 'full'; me.auto = false;
    if (g.mode === 'auto') { if (Math.abs(inp) > .05) { g.manT = 2.2; me.tx = me.x } else if (g.manT > 0) { g.manT -= dt; me.tx = me.x } else { aim(g, me, dt); turn = clamp((me.tx - me.x) / 2.4, -1, 1) * .8; me.auto = true } }
    move(g, me, P, dt, turn, hold);
    for (const q of g.all) if (!q.me) {
      const band = clamp((me.d - q.d) / 5000, -.05, .05), w = g.fieldWkg * (1 + q.f) * (1 + .07 * Math.sin(g.time / 11 + q.ph) + .05 * Math.sin(g.time / 3.7 + q.ph * 3)) * (1 + band);
      q.crank += (84 + q.f * 90 + 6 * Math.sin(g.time / 9 + q.ph)) / 60 * Math.PI * 2 * dt; q.charge = clamp(.8 + .45 * Math.sin(g.time / 7 + q.ph * 2), 0, 1); q.stand = g.course.gr[g.course.iAt(q.d)] > 4 || q.turboT > 0 ? Math.min(1, (q.stand || 0) + dt * 2) : Math.max(0, (q.stand || 0) - dt * 2);
      aim(g, q, dt); move(g, q, w * g.env.weight(), dt, clamp((q.tx - q.x) / 2.4, -1, 1) * .8, true); if (canTrick(g, q) && Math.random() < dt * .5) trick(g, q);
      if (q.hand && (q.itemT -= dt) <= 0) { const k = q.hand; q.hand = null; fire(g, q, k) } }
    for (let i = g.shots.length - 1; i >= 0; i--) { const s = g.shots[i]; s.t += dt; const k = Math.min(1, s.t / s.T); s.d = s.d0 + (s.to.d - s.d0) * k; s.x += (s.to.x - s.x) * Math.min(1, dt * 3); if (s.to.me) s.peak = Math.max(s.peak, P);
      if (k >= 1) { g.shots.splice(i, 1); if (s.to.me && s.peak > s.base * 1.25 && s.peak > 60) { me.invT = Math.max(me.invT, 1); g.env.msg('DODGED! +10 XP', '#5cf2c4'); g.env.xp(10); g.env.snd('block') } else hit(g, s.to, s.by, 'Seeker') } }
    const old = me.pos; rank(g); if (me.pos !== old && RACE_T - g.t > 4) g.env.snd(me.pos < old ? 'up' : 'down'); g.slicks = g.slicks.filter(s => s.d > me.d - 1500);
  }
  /* after the flag everyone rolls on */
  function coast(g, dt, P) { for (const q of g.all) { q.auto = true; aim(g, q, dt); q.hand = q.hand || 'turbo'; move(g, q, q.me ? P : q.P * .7, dt, clamp((q.tx - q.x) / 2.4, -1, 1) * .7, true) } }
  const tick = (g, dt) => { g.time += dt; g.shake = Math.max(0, g.shake - dt); g.flash = Math.max(0, g.flash - dt); for (const f of g.fx) f.t += dt; g.fx = g.fx.filter(f => f.t < .9) };
  /* plain simulation of the computer field, so the speed shown in the lobby is what they will really average */
  function sim(env, c, wkg, ref) { const b = { d: 0, v: 6 }; let d = 0; for (let t = 0; t < RACE_T; t += .25) { env.phys(b, wkg * env.weight() * 1.07, c.gr[c.iAt(d)] / 100, .5); d += b.v * WARP * FIELD_M * Math.pow(wkg / ref, .2) * .25 } return d / RACE_T }
  const fieldAvg = (env, c, wkg) => RIVALS.reduce((a, q) => a + sim(env, c, wkg * (1 + q[2]), wkg), 0) / RIVALS.length;
  function score(g) { rank(g); return g.rank.map((q, i) => { q.pts += PTS[i + 1]; return { name: q.name, me: !!q.me, col: q.col, bike: q.bike, v: (q.d - q.d0) / RACE_T, got: PTS[i + 1], q } }) }
  return { WARP, RACE_T, LOBBY_T, ITEMS, RIVALS, CLASSES, PTS, ORD, MAXCOIN, create, start, step, coast, tick, use, store, avgW, fieldAvg, score, rank, bikeOf };
})();
