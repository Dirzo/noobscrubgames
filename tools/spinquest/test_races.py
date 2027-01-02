"""Simulated races: lobby speed estimate vs actual, every course drawn, keys, hands-free trigger, recorded ride.
Run: python3 tools/spinquest/test_races.py   (needs: pip install playwright pillow && playwright install chromium)
Output goes to tools/spinquest/out/ (ignored by git)."""
import pathlib
HERE=pathlib.Path(__file__).resolve().parent; APP=HERE.parents[1]/'public/spinquest/index.html'; OUT=HERE/'out'; OUT.mkdir(exist_ok=True); O=str(OUT)
from playwright.sync_api import sync_playwright
SRC=APP.read_text()
T=SRC.replace("requestAnimationFrame(loop);\n}\n</script>","requestAnimationFrame(loop);\nwindow.X={get ride(){return ride},BLE,live,cfg,demo,update,drawGP,COURSES,gpHit,gpUse,ITEMS,gpSelect};\n}\n</script>"); assert T!=SRC
open(f'{O}/test.html','w').write(T)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1300,'height':860})
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)+(e.stack or '')[:300]))
    pg.goto((OUT/'test.html').as_uri()); pg.wait_for_timeout(300)
    pg.click('.tab[data-mode=gp]'); pg.wait_for_timeout(200); pg.screenshot(path=f'{O}/g_setup.png')
    pg.click('#btnStart'); pg.wait_for_timeout(1500); pg.screenshot(path=f'{O}/g_lobby.png')
    # full race simulated at fixed step; compare lobby prediction with field average
    for n in range(12):
        pg.evaluate("n=>{const g=X.ride.gp;g.pred=g.choices[1].avg;while(g.phase==='lobby')X.update(1/30);while(g.phase!=='lobby'){X.update(1/30);if(n%2&&g.me.item)X.gpUse(g.me)}}",n)
        print(pg.evaluate("()=>{const g=X.ride.gp;const o=g.results.filter(x=>!x.me);return [g.hist.at(-1).course,'pos',g.hist.at(-1).pos,'pred',g.pred.toFixed(1),'actual',(o.reduce((a,x)=>a+x.v,0)/7).toFixed(1),'me',g.lastV.toFixed(1),'spread',(g.results[0].v*180-g.results[7].v*180).toFixed(0)+'m','t',X.ride.t.toFixed(0),'hits',g.hits]}"))
    pg.wait_for_timeout(300); pg.screenshot(path=f'{O}/g_lobby2.png')
    for i,c in enumerate(['neon','ember','frost','coral','cloud','volt']):
        pg.evaluate("""([c,i])=>{const g=X.ride.gp;g.choices[1].c=X.COURSES.find(q=>q.id===c);g.sel=1;g.phase='lobby';g.t=2;while(g.phase!=='race')X.update(1/30);for(let k=0;k<30*(5+i*6);k++)X.update(1/30);const me=g.me;
          me.item=Object.keys(X.ITEMS)[i+1];g.all.slice(1,5).forEach((q,k)=>{q.d=me.d+14+k*22;q.x=q.tx=[-5,5,0,-5][k]});if(i==0)me.turboT=4;if(i==2)me.shieldT=9;if(i==4)g.slicks.push({d:me.d+60,x:0,by:me});document.querySelector('#gpLobby').hidden=true}""",[c,i])
        pg.wait_for_timeout(450); pg.screenshot(path=f'{O}/g_{c}.png')
    print('frame ms',pg.evaluate("()=>{const t=performance.now();for(let i=0;i<60;i++)X.drawGP(.016);return (performance.now()-t)/60}"))
    # keys + hands-free kick
    pg.evaluate("()=>{X.ride.gp.me.item='shield'}"); pg.keyboard.press('Space'); print('space',pg.evaluate("[X.ride.gp.me.item,X.ride.gp.me.shieldT>0,X.ride.paused]"))
    pg.evaluate("()=>{const g=X.ride.gp;g.me.item='turbo';g.t=100;for(let k=0;k<400;k++){g.me.item='turbo';X.update(1/30)}X.demo.cad+=14;g.t=100;X.update(1/30);X.update(1/30)}"); print('kick',pg.evaluate("[X.ride.gp.me.item,X.ride.gp.me.turboT]"))
    pg.keyboard.press('p'); print('paused',pg.evaluate("X.ride.paused")); pg.keyboard.press('p')
    for w,h in [(1024,700),(820,1100)]:
        pg.set_viewport_size({'width':w,'height':h}); pg.wait_for_timeout(300); pg.screenshot(path=f'{O}/g_r{w}.png')
        pg.evaluate("()=>{const g=X.ride.gp;while(g.phase!=='lobby')X.update(1/30)}"); pg.wait_for_timeout(300); pg.screenshot(path=f'{O}/g_l{w}.png')
        pg.evaluate("()=>{const g=X.ride.gp;while(g.phase!=='race'||g.t>150)X.update(1/30)}")
    pg.click('#bEnd'); pg.click('#bEnd'); pg.wait_for_timeout(300); pg.screenshot(path=f'{O}/g_sum.png')
    print('rec',pg.evaluate("()=>{const s=X.ride.samples;return [s.length,X.ride.t,s.every((x,i)=>!i||x.d>=s[i-1].d),s.at(-1).v*2.237,Math.min(...s.map(x=>x.alt)),Math.max(...s.map(x=>x.alt)),s.some(x=>Object.values(x).some(v=>Number.isNaN(v)))]}"))
    pg.click('#sumDone'); pg.click('.tab[data-mode=free]'); pg.click('#btnStart'); pg.wait_for_timeout(800); print('free ride still ok',pg.evaluate("!X.ride.gp && document.querySelector('#gpHud').hidden"))
    print('errors',errs); b.close()
