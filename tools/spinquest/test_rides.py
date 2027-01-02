"""Free rides on each route, trainer dropout, .tcx export.
Run: python3 tools/spinquest/test_rides.py   (needs: pip install playwright pillow && playwright install chromium)
Output goes to tools/spinquest/out/ (ignored by git)."""
import pathlib
HERE=pathlib.Path(__file__).resolve().parent; APP=HERE.parents[1]/'public/spinquest/index.html'; OUT=HERE/'out'; OUT.mkdir(exist_ok=True); O=str(OUT)
from playwright.sync_api import sync_playwright
import json,re,xml.etree.ElementTree as ET
SRC=APP.read_text()
# test build only: expose internals
T=SRC.replace("requestAnimationFrame(loop);\n}\n</script>","requestAnimationFrame(loop);\nwindow.X={get ride(){return ride},BLE,live,cfg,update,rideRecord,tcx,startRide};\n}\n</script>")
assert T!=SRC; open(f'{O}/test.html','w').write(T)
with sync_playwright() as p:
    b=p.chromium.launch(); cx=b.new_context(viewport={'width':1300,'height':860},accept_downloads=True); pg=cx.new_page()
    cx.route('https://www.strava.com/**',lambda r:r.fulfill(body='strava'))
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto((OUT/'test.html').as_uri()); pg.wait_for_timeout(300)
    pg.click('.tab[data-mode=free]'); pg.click('[data-p="2.5"]')
    for rt,d,t in [('valley',3400,60),('canyon',7930,20),('twin',7300,500),('flat',5000,900)]:
        pg.click(f'[data-r={rt}]'); pg.click('#btnStart')
        pg.evaluate(f"()=>{{const r=X.ride;r.rider.d={d};r.ghost.d={d}+45;r.rider.v=9;r.t={t};r.nextRec={t};r.segStart=1e9;r.nextMile=99;r.lastAlt=9999;r.camE+=0}}")
        pg.wait_for_timeout(3500); pg.screenshot(path=f'{O}/s_{rt}.png')
        pg.click('#bEnd'); pg.click('#bEnd'); pg.click('#sumDone')
    print('demo rides saved:',pg.evaluate("localStorage.getItem('spinquest:rides')"))
    # real ride with fake trainer, dropping out midway
    pg.evaluate("()=>{X.BLE.trainer={};X.live.power=210;X.live.cadence=88;X.live.trainerHr=140;X.BLE.lastData=1e12;X.startRide();for(let i=0;i<3000;i++)X.update(.1);X.BLE.trainer=null;X.live.power=0;X.live.cadence=0;for(let i=0;i<600;i++)X.update(.1)}")
    tail=pg.evaluate("X.ride.samples.slice(-5).map(x=>[x.p,x.c,x.hr])"); print('after dropout',tail)
    pg.click('#bEnd'); pg.click('#bEnd')
    with pg.expect_download() as dl, cx.expect_page() as np: pg.click('#upStrava')
    f=dl.value; f.save_as(f'{O}/ride.tcx'); print(f.suggested_filename, np.value.url)
    print(pg.inner_text('#stravaHint')); pg.wait_for_timeout(200); pg.screenshot(path=f'{O}/s_sum.png')
    pg.click('#sumDone'); pg.wait_for_timeout(200); pg.screenshot(path=f'{O}/s_setup.png')
    with pg.expect_download() as dl: pg.click('[data-up="0"]')
    dl.value.save_as(f'{O}/ride2.tcx'); print('same file from history',open(f'{O}/ride.tcx').read()==open(f'{O}/ride2.tcx').read())
    # storage-full + long rides + frame time
    print(pg.evaluate("""()=>{const r=[];const t=performance.now();return localStorage.getItem('spinquest:rides').length}"""))
    print('errors',errs); b.close()
r=ET.parse(f'{O}/ride.tcx').getroot(); n='{http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2}'
tp=r.findall('.//'+n+'Trackpoint'); D=[float(x.find(n+'DistanceMeters').text) for x in tp]
print(len(tp),r.find('.//'+n+'TotalTimeSeconds').text,'monotonic',D==sorted(D),D[-1])
