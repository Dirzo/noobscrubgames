/* Opens the real page for a test, with its private variables reachable as window.T */
import fs from 'node:fs'; import path from 'node:path'; import { launch, serve, ROOT } from './lib.mjs';
const html = () => { const h = fs.readFileSync(path.join(ROOT, 'spinquest/index.html'), 'utf8'), a = '\nrequestAnimationFrame(loop);\n}'; if (!h.includes(a)) throw new Error('page layout changed: cannot hook the tests in'); return h.replace(a, '\nrequestAnimationFrame(loop);\nwindow.T={get ride(){return ride},get G(){return G},cfg,BLE,live,CT,gpAct,gpPodium,endRide,tcx,rideRecord,openStrava,store,setGrade,demo,update};\n}') };
export async function app(opts = {}, api) {
  const s = await serve(async (q, u) => { if (u.pathname === '/spinquest/' || u.pathname === '/spinquest') return { type: 'text/html', body: html() }; const a = api && await api(q, u); if (a) return a; if (u.pathname.startsWith('/spinquest/api')) return { status: 404, type: 'text/html', body: 'no' } }), b = await launch();
  const open = async (o = {}) => { const p = await b.page({ ...opts, ...o, init: (o.cfg ? `if(!localStorage.getItem('spinquest:cfg'))localStorage.setItem('spinquest:cfg',${JSON.stringify(JSON.stringify(o.cfg))});` : '') + (o.init || '') }); await p.goto(s.url + '/spinquest/');
    p.start = async () => { await p.ev(() => { const b = document.querySelector('#btnStart'); b.click(); if (!T.ride) b.click() }); await p.sleep(300) };
    /* straight to racing: skip the lobby and the countdown */
    p.race = async () => { await p.ev(() => { T.ride.gp.t = 3 }); await p.sleep(150); await p.ev(() => { T.ride.gp.t = 0 }); await p.sleep(150) }; p.leak = () => p.ev(() => [document.documentElement.scrollWidth - innerWidth]); return p };
  return { open, url: s.url, close: async () => { await b.close(); s.close() } } }
