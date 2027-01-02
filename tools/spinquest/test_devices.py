"""Mock KICKR and Zwift controllers through a full session: watts, resistance, buttons, finish, upload file, share image, recovery.
Run: python3 tools/spinquest/test_devices.py   (needs: pip install playwright pillow && playwright install chromium)
Output goes to tools/spinquest/out/ (ignored by git)."""
import pathlib
HERE=pathlib.Path(__file__).resolve().parent; APP=HERE.parents[1]/'public/spinquest/index.html'; OUT=HERE/'out'; OUT.mkdir(exist_ok=True); O=str(OUT)
from playwright.sync_api import sync_playwright
import xml.etree.ElementTree as ET
T=APP.read_text(); M="requestAnimationFrame(loop);\n}\n</script>"; assert T.count(M)==1
T=T.replace(M,"requestAnimationFrame(loop);\nwindow.X={get ride(){return ride},BLE,ZC,live,cfg,update,shareCard,rideRecord,zMsg};\n}\n</script>")
open(f'{O}/test.html','w').write(T)
MOCK="""
(()=>{const u=x=>typeof x==='number'?x.toString(16):x;window.W=[];window.NEXT=null;
class Ch extends EventTarget{constructor(id){super();this.id=id;this.properties={writeWithoutResponse:true}}async op(f){if(this.d.busy){window.CLASH=(window.CLASH||0)+1;throw new Error('GATT operation already in progress')}this.d.busy=1;await new Promise(r=>setTimeout(r,15));this.d.busy=0;f()}async startNotifications(){await this.op(()=>this.sub=1)}
 send(a){this.value=new DataView(new Uint8Array(a).buffer);this.dispatchEvent(new Event('characteristicvaluechanged'))}
 async writeValueWithResponse(b){await this.op(()=>0);W.push([performance.now(),this.id,[...b]])} async writeValueWithoutResponse(b){await this.op(()=>0);W.push([performance.now(),this.id,[...b]]);const v2=this.d.name.includes('V2');if(b.length===(v2?8:6)){this.hello=1;setTimeout(()=>this.d.ch['00000004-19ca-4651-86e5-fa29dcdd09d1'].send([82,105,100,101,79,110]),30)}}}
window.mk=(name,sv)=>{const d=new EventTarget();d.name=name;d.ch={};for(const s in sv)for(const c of sv[s]){d.ch[c]=new Ch(c);d.ch[c].d=d}
 d.gatt={connect:async()=>({getPrimaryService:async s=>{if(!sv[u(s)])throw new Error('no service');return{getCharacteristic:async c=>{if(!sv[u(s)].includes(u(c)))throw new Error('no char');return d.ch[u(c)]}}}})};return d};
Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async o=>{window.OPT=o;return NEXT}},configurable:true});
window.SHARED=null;navigator.canShare=o=>true;navigator.share=async o=>{SHARED=[o.files[0].name,o.files[0].type,o.files[0].size]};
})()"""
Z=lambda n:f"0000000{n}-19ca-4651-86e5-fa29dcdd09d1"
with sync_playwright() as p:
    b=p.chromium.launch(); cx=b.new_context(viewport={'width':412,'height':790},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=cx.new_page(); pg.add_init_script(MOCK)
    cx.route('https://www.strava.com/**',lambda r:r.fulfill(body='strava')); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)+str(e.stack)[:200]))
    ev=pg.evaluate
    pg.goto((OUT/'test.html').as_uri()); pg.wait_for_timeout(200)
    ev("()=>{window.K=mk('KICKR CORE',{'1826':['2ad2','2ad9'],'1818':['2a63']});NEXT=K}"); pg.click('#btnTrainer'); pg.wait_for_timeout(400)
    IB="([w,c])=>{const q=new Uint8Array(8),v=new DataView(q.buffer);v.setUint16(0,0x44,true);v.setUint16(4,c*2,true);v.setInt16(6,w,true);K.ch['2ad2'].send([...q])}"
    print('subscribed',ev("[K.ch['2ad2'].sub,K.ch['2a63'].sub,K.ch['2ad9'].sub]"),'control',ev("W.filter(x=>x[1]==='2ad9').map(x=>x[2])"),'clashes',ev("window.CLASH"))
    ev(IB,[233,87]); pg.wait_for_timeout(350); print('FTMS only:',pg.inner_text('#liveW'))
    ev("()=>K.ch['2a63'].send([0,0,250,0])"); ev(IB,[233,87]); pg.wait_for_timeout(350); print('power service wins:',pg.inner_text('#liveW'))
    ids="['%s']"%"','".join(Z(i) for i in (2,3,4))
    for nm,sv in [('Zwift Click','Z1'),('Zwift Click V2','fc82'),('Zwift Play','Z1')]:
        ev("([n,s,ids])=>{NEXT=mk(n,{[s]:ids});(window.C=window.C||{})[n]=NEXT}",[nm,Z(1) if sv=='Z1' else 'fc82',[Z(i) for i in (2,3,4)]]); pg.click('#btnCtl'); pg.wait_for_timeout(2300)
    print('hello sent',ev("Object.values(C).map(c=>!!c.ch['%s'].hello)"%Z(3))); print(pg.inner_text('#ctlHint'))
    A=Z(2)
    def fc(bit):
        v=(~bit)&0xffffffff; o=[]
        while v>127: o.append(v&127|128); v>>=7
        return [0x23,8]+o+[v]
    press=lambda n,msg: ev("([n,m,a])=>C[n].ch[a].send(m)",[n,msg,A])
    press('Zwift Click V2',fc(0)); press('Zwift Click V2',fc(64)); print('Y:',pg.inner_text('#ctlHint')); press('Zwift Click V2',fc(0))
    press('Zwift Click',[0x37,8,0,16,1]); print('click+:',pg.inner_text('#ctlHint')); press('Zwift Click',[0x37,8,1,16,1]); pg.wait_for_timeout(200)
    press('Zwift Play',[7,8,0,16,1,24,0,32,1,40,1,48,1,56,1,64,0]); print('play Z:',pg.inner_text('#ctlHint')); press('Zwift Play',[7,8,0,16,1,24,1,32,1,40,1,48,1,56,1,64,0])
    print(pg.inner_text('#ctlLog'));pg.screenshot(path=f'{O}/v5_setup.png')
    pg.tap('.tab[data-mode=gp]'); pg.tap('#btnStart'); pg.wait_for_timeout(300)
    # live power through the trainer channel
    PW="w=>{const q=new Uint8Array(8);new DataView(q.buffer).setInt16(2,w,true);K.ch['2a63'].send([...q]);X.live.cadence=90}"
    s0=ev("X.ride.gp.sel"); press('Zwift Click V2',fc(4)); print('lobby select',s0,'->',ev("X.ride.gp.sel")); press('Zwift Click V2',fc(0)); pg.wait_for_timeout(200)
    press('Zwift Click V2',fc(16)); print('A starts, t=',ev("X.ride.gp.t<=3")); press('Zwift Click V2',fc(0))
    for i in range(18): ev(PW,170); pg.wait_for_timeout(250)
    print('on screen',pg.inner_text('#hPow').replace(chr(10),' '),pg.inner_text('#hcPow label'));print('phase',ev("X.ride.gp.phase"))
    ev("()=>{X.ride.gp.me.tx=0;X.ride.gp.me.item='shield'}"); press('Zwift Click V2',fc(1)); print('left ->',ev("X.ride.gp.me.tx")); press('Zwift Click V2',fc(0)); pg.wait_for_timeout(180); press('Zwift Click V2',fc(0x1000)); print('plus fires ->',ev("[X.ride.gp.me.item,X.ride.gp.me.shieldT>0]")); press('Zwift Click V2',fc(0))
    # resistance commands in real time over 25 s
    ev("()=>{W.length=0}"); 
    for i in range(100): ev(PW,175+(i%7)); pg.wait_for_timeout(250)
    w=[x for x in ev("W") if x[1]=='2ad9' and x[2][0]==0x11]; g=[(x[2][3]|x[2][4]<<8) for x in w]; g=[(v-65536 if v>32767 else v)/100 for v in g]; t=[x[0] for x in w]
    print('grade cmds',len(w),'in 25s; min gap ms',round(min(b-a for a,b in zip(t,t[1:]))),'max step %',round(max(abs(b-a) for a,b in zip(g,g[1:])),2),'range',min(g),max(g))
    # power step response, feather off
    print('step',ev("""()=>{const r=X.ride,m=r.gp.me;const run=(w,s)=>{X.live.power=w;X.BLE.lastData=1e12;for(let i=0;i<s*30;i++){m.turboT=m.padT=m.hitT=m.stormT=0;r.gp.t=100;X.update(1/30)}return Math.round(m.b.v*m.sens*22.37)};const base=run(170,20);const o=[base];for(const s of [.5,.5,1,2,4])o.push(run(300,s));return o}"""))
    ev("()=>{const g=X.ride.gp;X.live.power=185;for(let n=0;n<3;n++){while(g.phase!=='lobby'){X.update(1/30);if(g.me.item&&Math.random()<.02){const k=g.me.item;dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' '}))}}if(n<2)while(g.phase!=='race')X.update(1/30)}}")
    print(ev("[X.ride.gp.race,X.ride.gp.hist.map(h=>h.pos),X.ride.gp.used]"))
    pg.tap('#bEnd'); print('1st tap:',pg.inner_text('#bEnd'),'ended',ev("!!X.ride.ended")); pg.tap('#bEnd'); pg.wait_for_timeout(500); print('2nd tap ended',ev("!!X.ride.ended"), 'release grade',ev("W.filter(x=>x[1]==='2ad9').at(-1)[2]"))
    pg.screenshot(path=f'{O}/v5_sum.png');bb=pg.locator('#upStrava').bounding_box();print('upload button visible without scrolling',bb['y']+bb['height']<790,bb)
    with pg.expect_download() as d, cx.expect_page(): pg.tap('#upStrava')
    d.value.save_as(f'{O}/gp.tcx'); print(d.value.suggested_filename); print(pg.inner_text('#stravaHint'))
    pg.tap('#shImg'); pg.wait_for_timeout(300); print('shared',ev("SHARED"))
    with pg.expect_download() as d: pg.tap('#dlImg')
    d.value.save_as(f'{O}/card.png'); print(d.value.suggested_filename)
    pg.tap('#sumDone'); pg.wait_for_timeout(200)
    with pg.expect_download() as d: pg.tap('[data-img="0"]')
    d.value.save_as(f'{O}/card2.png'); print('remade same',open(f'{O}/card.png','rb').read()==open(f'{O}/card2.png','rb').read())
    # crash recovery
    ev("()=>{const l=JSON.parse(localStorage['spinquest:rides'])[0];l.t0+=9e6;localStorage['spinquest:live']=JSON.stringify(l)}"); pg.reload(); pg.wait_for_timeout(300); print('recovered',ev("[JSON.parse(localStorage['spinquest:rides']).length,localStorage['spinquest:live']]"))
    # free ride image, demo
    pg.tap('.tab[data-mode=free]'); pg.tap('#btnStart'); print('no trainer, 1 tap: started',ev('!!X.ride'),pg.inner_text('#btnStart')); pg.tap('#btnStart'); pg.wait_for_timeout(300); print(pg.inner_text('#hcPow label'));bb=pg.locator('#bEnd').bounding_box();print('End ride on screen',bb['x']+bb['width']<=412 and bb['y']+bb['height']<=790,bb);pg.screenshot(path=f'{O}/v5_demo.png');ev("()=>{window.K=mk('KICKR CORE',{'1826':['2ad2','2ad9'],'1818':['2a63']});NEXT=K}");pg.tap('#pillTrainer');pg.wait_for_timeout(400);print('pill connect:',ev('!!X.ride'),pg.inner_text('#pillTrainer'));pg.evaluate('()=>{X.BLE.trainer=null}');pg.tap('#btnStart');pg.tap('#btnStart');pg.wait_for_timeout(200); ev("()=>{for(let i=0;i<9000;i++)X.update(.1)}"); pg.tap('#bEnd'); pg.tap('#bEnd'); pg.wait_for_timeout(300)
    with pg.expect_download() as d: pg.tap('#dlImg')
    d.value.save_as(f'{O}/card3.png')
    print('errors',errs); b.close()
r=ET.parse(f'{O}/gp.tcx').getroot();n='{http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2}';tp=r.findall('.//'+n+'Trackpoint');D=[float(x.find(n+'DistanceMeters').text) for x in tp];print('tcx',len(tp),D==sorted(D),D[-1])
from PIL import Image
a=[Image.open(f'{O}/{f}.png').convert('RGB').resize((540,675)) for f in ('card','card3')]; a+=[Image.open(f'{O}/v5_sum.png').convert('RGB').resize((412,790)),Image.open(f'{O}/v5_demo.png').convert('RGB').resize((412,790))]
im=Image.new('RGB',(1904,790));o=0
for q in a: im.paste(q,(o,0));o+=q.width
im.save(f'{O}/v5.png')
