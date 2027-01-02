/* SpinQuest tracks: eight courses as closed 3D curves, plus what sits on them (boxes, coins, pads, jumps, splits, hazards).
   Pure data and maths, no drawing, so the race logic and the tests can use it without WebGL.
   Distances are game units: a rider covers about 90 a second. */
window.SQT = (() => {
  const SEG = 6, HW = 9, JUMP = 84, RUNUP = 16;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) };
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) };

  /* pts: [x, height, z]. Everything else is given as a fraction of one lap. */
  const DEFS = [
    { id: 'coral', name: 'Coral Bay', tag: 'Beach sprint and a glass tunnel under the sea', hazard: 'crab',
      sky: ['#1273d6', '#5cc6f2', '#fff0cf'], sun: '#fff3c4', far: '#3fb0a0', far2: '#2a8f94', ground: ['#f2d892', '#ecd088'], edge: '#ff5c8a',
      tunnels: [[.355, .5, 'glass']], jumps: [.64], splits: [[.79, .86]],
      pts: [[0,6,0],[250,6,-30],[480,8,40],[570,16,230],[440,22,380],[230,14,370],[110,4,500],[190,-14,680],[400,-27,760],[620,-27,700],[780,-14,820],[700,6,1000],[450,9,1050],[200,10,1000],[-20,14,880],[-170,20,700],[-120,12,480],[-260,8,300],[-230,6,80]] },
    { id: 'candy', name: 'Gumdrop Gulch', tag: 'Doughnut hoops over a chocolate river', hazard: 'gumball',
      sky: ['#ff8fc4', '#ffc3dd', '#fff4d6'], sun: '#fffbe6', far: '#f39ac4', far2: '#d978b4', ground: ['#b8efc9', '#a5e6ba'], edge: '#ff4f8b',
      tunnels: [[.05, .1, 'donut'], [.56, .62, 'donut']], jumps: [.345, .735], splits: [[.44, .51]],
      pts: [[0,10,0],[220,10,0],[420,18,-60],[600,30,20],[630,34,220],[460,28,330],[280,16,270],[160,12,390],[240,16,560],[440,30,600],[620,44,700],[560,52,880],[360,44,900],[200,34,780],[40,26,880],[-140,18,820],[-190,12,620],[-80,10,450],[-170,8,270],[-180,8,90]] },
    { id: 'hollow', name: 'Pumpkin Hollow', tag: 'Twisty haunted woods by moonlight', hazard: 'ghost',
      sky: ['#150b33', '#47256f', '#e2793d'], sun: '#ffe9b0', far: '#2c1a4d', far2: '#1d1138', ground: ['#2b3d2c', '#314631'], edge: '#ff8a1f',
      tunnels: [[.3, .35, 'wood']], jumps: [.62], splits: [[.13, .19], [.8, .86]],
      pts: [[0,10,0],[200,12,40],[340,18,180],[500,22,160],[650,14,280],[560,8,450],[380,10,420],[250,16,540],[350,26,690],[550,30,700],[670,24,860],[500,16,980],[300,14,900],[140,10,1000],[-60,8,920],[-70,10,720],[80,14,600],[60,16,420],[-120,14,340],[-180,10,140]] },
    { id: 'ember', name: 'Ember Volcano', tag: 'Spiral up the crater, then leap off it', hazard: 'fireball',
      sky: ['#2a0f2e', '#b23a2e', '#ffb35c'], sun: '#ffdf9a', far: '#5a2430', far2: '#3c1824', ground: ['#5a3a38', '#674340'], edge: '#ffb020',
      tunnels: [[.42, .47, 'cave']], jumps: [.655], splits: [[.1, .16]],
      pts: [[0,8,0],[260,8,-40],[520,14,20],[760,28,160],[840,46,400],[720,64,640],[460,80,740],[200,94,650],[105,106,430],[195,118,240],[400,128,170],[590,136,260],[645,142,420],[550,146,565],[380,146,590],[215,138,680],[40,112,800],[-150,80,780],[-300,50,610],[-260,30,390],[-340,16,200],[-230,8,30]] },
    { id: 'frost', name: 'Frostline Pass', tag: 'Ice caves under the northern lights', hazard: 'snowball',
      sky: ['#071a3e', '#1f5c8c', '#bfe8f2'], sun: '#e9f6ff', far: '#7fa8cf', far2: '#5b86b4', ground: ['#e6f1fb', '#d6e6f4'], edge: '#35d6ff',
      tunnels: [[.3, .385, 'ice']], jumps: [.53], splits: [[.68, .74]],
      pts: [[0,20,0],[240,24,-40],[460,40,40],[560,60,240],[420,76,400],[210,86,380],[60,96,520],[140,104,720],[360,100,800],[580,84,760],[760,62,880],[720,44,1080],[500,34,1140],[280,30,1040],[80,24,1120],[-140,20,1040],[-180,18,820],[-100,20,640],[-220,18,440],[-260,16,200]] },
    { id: 'neon', name: 'Neon Skyway', tag: 'Corkscrew through the midnight city', hazard: 'drone',
      sky: ['#07041f', '#3b1470', '#ff4fa0'], sun: '#ffd36b', far: '#2a1060', far2: '#1a0a44', ground: ['#150a33', '#1b0e40'], edge: '#00e5ff',
      tunnels: [[.18, .25, 'ring'], [.66, .72, 'ring']], jumps: [.55], splits: [[.79, .85]],
      pts: [[0,30,0],[260,30,0],[500,34,60],[610,44,260],[460,56,410],[270,66,300],[350,78,110],[560,90,110],[760,90,230],[800,80,440],[650,70,600],[660,56,800],[480,46,930],[280,44,820],[120,50,660],[-60,50,740],[-240,42,640],[-220,34,420],[-80,30,280],[-180,28,110]] },
    { id: 'cloud', name: 'Cloud Summit', tag: 'Island-hopping above the weather', hazard: 'bird',
      sky: ['#3f5bd6', '#9fb4ff', '#ffe3ee'], sun: '#fff6d8', far: '#b6bdf4', far2: '#d3d4fa', ground: ['#8fd88a', '#7fcf7c'], edge: '#ff7ad9',
      tunnels: [[.2, .24, 'rainbow']], jumps: [.1, .43, .7], splits: [[.55, .61]],
      pts: [[0,60,0],[230,66,-60],[440,84,20],[480,108,220],[300,128,340],[130,146,460],[220,160,640],[430,156,680],[600,136,560],[790,112,620],[860,92,820],[700,78,980],[480,72,900],[300,60,1000],[100,48,940],[-60,40,780],[-240,36,680],[-290,42,460],[-160,50,300],[-220,56,110]] },
    { id: 'star', name: 'Starlight Ring', tag: 'A rainbow road that rolls right over', hazard: 'asteroid',
      sky: ['#03020f', '#140a3a', '#3a1766'], sun: '#fff2c0', far: '#1c1046', far2: '#120a30', ground: ['#120a30', '#1a0f42'], edge: '#ffffff',
      tunnels: [[.33, .37, 'ring']], jumps: [.48], splits: [[.14, .2]], rolls: [[.58, .74]],
      pts: [[0,40,0],[280,40,0],[520,50,80],[640,70,280],[540,90,480],[300,100,560],[60,96,640],[-60,84,840],[80,70,1020],[320,60,1000],[450,50,820],[420,44,620],[470,36,420],[380,30,250],[190,26,190],[0,26,290],[-210,30,260],[-330,36,80],[-210,40,-70]] }
  ];

  function build(def, mirror) {
    const pts = def.pts.map(p => [p[0], p[1], mirror ? -p[2] : p[2]]), K = pts.length, dense = [];
    for (let k = 0; k < K; k++) {
      const a = pts[(k + K - 1) % K], b = pts[k], c = pts[(k + 1) % K], d = pts[(k + 2) % K];
      for (let j = 0; j < 40; j++) { const t = j / 40, t2 = t * t, t3 = t2 * t;
        dense.push([0, 1, 2].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))) }
    }
    const acc = [0]; for (let i = 1; i <= dense.length; i++) { const p = dense[i - 1], q = dense[i % dense.length]; acc.push(acc[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])) }
    const L = acc[dense.length], N = Math.round(L / SEG); let P = [], j = 0;
    for (let i = 0; i < N; i++) { const s = i / N * L; while (acc[j + 1] < s) j++; const p = dense[j], q = dense[(j + 1) % dense.length], t = (s - acc[j]) / (acc[j + 1] - acc[j]); P.push([0, 1, 2].map(k => p[k] + (q[k] - p[k]) * t)) }
    const at = i => (i % N + N) % N, sm = (a, w) => a.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += a[at(i + k)]; return s / (2 * w + 1) });
    const ys = sm(sm(P.map(p => p[1]), 9), 6); P.forEach((p, i) => p[1] = ys[i]);
    const F = P.map((_, i) => { const a = P[at(i - 1)], b = P[at(i + 1)], v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...v); return v.map(x => x / l) });
    /* curve: 1/radius, positive = right-hand bend */
    let cv = F.map((_, i) => { const a = F[at(i - 1)], b = F[at(i + 1)]; return -(a[2] * b[0] - a[0] * b[2]) / (2 * SEG) }); cv = sm(sm(cv, 5), 3);
    const c = Object.assign({}, def, { mirror: !!mirror, key: def.id + (mirror ? '-m' : ''), N, len: N * SEG, P, F, cv, SEG });
    if (mirror) c.name = 'Mirror ' + def.name;
    const fr = f => f * c.len, bank = cv.map(k => clamp(k * 36, -.3, .3));
    c.roll = new Float64Array(N); for (const [a, b] of def.rolls || []) for (let i = 0; i < N; i++) { const u = (i / N - a) / (b - a); if (u > 0 && u < 1) c.roll[i] = Math.PI * 2 * smooth(u) }
    c.R = []; c.U = [];
    for (let i = 0; i < N; i++) { const f = F[i], l = Math.hypot(f[0], f[2]), r = [-f[2] / l, 0, f[0] / l], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], a = bank[i] + c.roll[i], C = Math.cos(a), S = Math.sin(a);
      c.R.push(r.map((v, k) => v * C - u[k] * S)); c.U.push(u.map((v, k) => v * C + r[k] * S)) }
    c.gr = sm(F.map(f => f[1] * 100 / 1.6), 6); c.h = P.map(p => p[1]);
    c.jumps = (def.jumps || []).map(f => Math.round(fr(f) / SEG) * SEG); c.splits = (def.splits || []).map(a => a.map(fr)); c.tunnels = (def.tunnels || []).map(a => [fr(a[0]), fr(a[1]), a[2]]);
    c.hw = new Float64Array(N).fill(HW); c.island = new Float64Array(N);
    for (const [a, b] of c.splits) for (let i = 0; i < N; i++) { const s = i * SEG, k = Math.min(smooth((s - a + 60) / 60), smooth((b + 60 - s) / 60)); c.hw[i] = Math.max(c.hw[i], HW + 5 * k); if (s >= a && s <= b) c.island[i] = 3.4 * Math.min(1, Math.min(s - a, b - s) / 30 + .15) }
    /* things to ride through, kept clear of jumps and splits */
    const busy = (s, m = 0) => c.jumps.some(j => s > j - 50 - m && s < j + JUMP + 30 + m) || c.splits.some(([a, b]) => s > a - 50 - m && s < b + 30 + m), push = (s, m) => { let n = 0; while (busy(s, m) && n++ < 90) s = (s + 12) % c.len; return s };
    c.boxes = []; for (const f of [.07, .29, .51, .76]) { const s = push(fr(f), 10); for (const x of [-6.3, -2.1, 2.1, 6.3]) c.boxes.push({ s, x }) }
    const near = (s, m) => c.boxes.some(b => Math.abs(b.s - s) < m);
    c.pads = []; for (let k = 0; k < 6; k++) { const s = push(fr(.035 + k / 6.2), 5); if (!near(s, 26)) c.pads.push({ s, x: (Math.floor(hash(k * 3.7 + def.id.length + (mirror ? 5 : 0)) * 3) - 1) * 5 }) }
    c.coins = []; const run = (s, x0, x1, n) => { for (let i = 0; i < n; i++) c.coins.push({ s: s + i * 11, x: x0 + (x1 - x0) * i / (n - 1) }) };
    for (let k = 0; k < 9; k++) { const s = fr(.012 + k / 9), a = (hash(k * 5.1 + def.name.length) - .5) * 12, e = clamp(a + (hash(k * 2.3) - .5) * 9, -7, 7); if (!busy(s, 20) && !busy(s + 55, 10) && !near(s + 28, 34)) run(s, a, e, 6) }
    c.splits.forEach(([a, b], i) => { const g = hash(i * 7 + def.id.length + (mirror ? 3 : 0)) > .5 ? 1 : -1, n = Math.floor((b - a - 50) / 11); run(a + 30, g * 8.6, g * 8.6, n); c.pads.push({ s: a + 40, x: -g * 8.6 }, { s: (a + b) / 2 + 20, x: -g * 8.6 }); c.splits[i].coinSide = g });
    c.jumps.forEach(j => run(j + 18, 0, 0, 5)); c.coins.forEach(q => { q.s = (q.s + c.len) % c.len; q.air = c.jumps.some(j => q.s > j && q.s < j + JUMP) });
    c.hazards = []; for (let k = 0; k < 4; k++) { const s = push(fr(.16 + k * .225), 12); if (!near(s, 50) && !c.pads.some(p => Math.abs(p.s - s) < 30)) c.hazards.push({ s, ph: k * 1.9, w: .8 + hash(k + 4) * .5 }) }
    c.mod = s => ((s % c.len) + c.len) % c.len;
    /* rise above the road: run-up ramp, then a fixed-length arc, so a jump always lands whatever your speed */
    c.hop = d => { const s = c.mod(d); for (const j of c.jumps) { if (s >= j - RUNUP && s < j) { const t = (s - j + RUNUP) / RUNUP; return 3 * t * t } if (s >= j && s < j + JUMP) { const u = (s - j) / JUMP; return 3 * (1 - u) + 22 * u * (1 - u) } } return 0 };
    c.air = d => { const s = c.mod(d); return c.jumps.some(j => s >= j && s < j + JUMP) };
    c.iAt = d => Math.floor(c.mod(d) / SEG) % N;
    c.pose = (d, x, h, o = [0, 0, 0]) => { const q = c.mod(d) / SEG, i = Math.floor(q) % N, k = (i + 1) % N, t = q - Math.floor(q), p = P[i], p2 = P[k], r = c.R[i], r2 = c.R[k], u = c.U[i], u2 = c.U[k];
      for (let n = 0; n < 3; n++) o[n] = p[n] + (p2[n] - p[n]) * t + (r[n] + (r2[n] - r[n]) * t) * x + (u[n] + (u2[n] - u[n]) * t) * h; return o };
    c.frame = d => { const q = c.mod(d) / SEG, i = Math.floor(q) % N, k = (i + 1) % N, t = q - Math.floor(q), mixv = (a, b) => { const v = [0, 1, 2].map(n => a[n] + (b[n] - a[n]) * t), l = Math.hypot(...v); return v.map(z => z / l) }; return { F: mixv(F[i], F[k]), R: mixv(c.R[i], c.R[k]), U: mixv(c.U[i], c.U[k]) } };
    c.hazX = (h, t) => Math.sin(t * h.w + h.ph) * 6.6;
    return c;
  }
  const COURSES = DEFS.map(d => build(d)), cache = {};
  const get = (id, mirror) => mirror ? (cache[id] = cache[id] || build(DEFS.find(d => d.id === id), true)) : COURSES.find(c => c.id === id);

  const CUPS = [
    { id: 'pedal', name: 'Pedal Cup', col: '#ffb020', courses: ['coral', 'candy', 'hollow', 'ember'], line: 'Sun, sugar, spooks and lava' },
    { id: 'chain', name: 'Chain Cup', col: '#4dc8ff', courses: ['frost', 'neon', 'cloud', 'star'], line: 'Ice, neon, sky and outer space' },
    { id: 'mirror', name: 'Mirror Cup', col: '#ff6ad5', courses: ['candy', 'frost', 'ember', 'cloud'], mirror: true, line: 'Every bend goes the other way' },
    { id: 'crown', name: 'Crown Cup', col: '#8cf56a', courses: ['hollow', 'neon', 'coral', 'star'], mirror: true, line: 'The last four, flipped' }];

  /* Two bikes for each style of riding. The charge (0 to 1) only ever changes game speed, never the recorded ride.
     step(q, r, dt): r = {P watts, avg 30 s average, C rpm, cAvg, gr grade}. Returns how fast charge fills, per second. */
  const BIKES = [
    { id: 'hummer', name: 'Hummingbird', style: 'Cadence', c: '#19d3c5', c2: '#ff5ca8', how: 'Spin at 95 rpm or more', perk: 'Wings fill up for +8% speed', max: .08, hand: 1.05, stats: [5, 2, 3],
      step: r => r.C >= 95 ? 1 / 6 : -1 / 3 },
    { id: 'fox', name: 'Disco Fox', style: 'Cadence', c: '#ff8a2b', c2: '#b06bff', how: 'Hold one rhythm, any rpm', perk: '+8% speed, corner boosts last twice as long', max: .08, hand: 1.25, stats: [4, 3, 3], drift: 1,
      step: r => r.C > 50 && Math.abs(r.C - r.cAvg) < 4 ? 1 / 10 : -1 / 4 },
    { id: 'rhino', name: 'Thunder Rhino', style: 'Sprint', c: '#8f9bb8', c2: '#ffd23f', how: 'Sprint 30% over your average', perk: 'Charge for up to +20% speed while it lasts', max: .2, hand: .85, stats: [1, 5, 2],
      step: r => r.P > r.avg * 1.3 && r.P > 60 ? 1 / 1.2 : -1 / 2 },
    { id: 'comet', name: 'Comet', style: 'Sprint', c: '#3d6bff', c2: '#ffe14d', how: 'Sprint while you are boosting', perk: 'Up to +10% speed, turbos and pads last 30% longer', max: .1, hand: 1, stats: [2, 4, 3], boost: 1,
      step: r => r.P > r.avg * 1.2 && r.P > 60 ? 1 / .8 : -1 / 1.5 },
    { id: 'tortoise', name: 'Turbo Tortoise', style: 'Steady power', c: '#3fae5a', c2: '#c8f06a', how: 'Keep watts within 7% of your average', perk: 'Builds to +8% speed, then grows a shield', max: .08, hand: .9, stats: [2, 1, 5], shell: 1,
      step: r => r.P > 40 && Math.abs(r.Ps - r.avg) < r.avg * .07 ? 1 / 22 : -1 / 7 },
    { id: 'goat', name: 'Mountain Goat', style: 'Steady power', c: '#f4efe4', c2: '#c9763f', how: 'Hold steady watts on the climbs', perk: '+4% speed and climbs shrink by up to 20%', max: .04, hand: 1, stats: [3, 2, 4], climb: .2,
      step: r => r.P > 40 && Math.abs(r.Ps - r.avg) < r.avg * .12 ? 1 / 12 : -1 / 5 }];
  return { SEG, HW, JUMP, RUNUP, COURSES, CUPS, BIKES, get, hash, clamp, smooth };
})();
