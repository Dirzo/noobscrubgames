"""Finish and upload buttons visible at phone sizes with the Android address bar showing.
Run: python3 tools/spinquest/test_phone_layout.py   (needs: pip install playwright pillow && playwright install chromium)
Output goes to tools/spinquest/out/ (ignored by git)."""
import pathlib
HERE=pathlib.Path(__file__).resolve().parent; APP=HERE.parents[1]/'public/spinquest/index.html'; OUT=HERE/'out'; OUT.mkdir(exist_ok=True); O=str(OUT)
# Chrome on Android counts the hidden address bar in "100vh": imitate with +56px
from playwright.sync_api import sync_playwright
(OUT/'page.html').write_text(APP.read_text().replace('calc(100vh -','calc(100vh + 56px -'))
with sync_playwright() as p:
    b=p.chromium.launch()
    for v in ('new',):
        for w,h in [(412,777),(360,584),(860,300)]:
            for m in ('gp','workout','free'):
                cx=b.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,device_scale_factor=1.5); pg=cx.new_page(); pg.goto((OUT/'page.html').as_uri()); pg.tap(f'.tab[data-mode={m}]'); pg.tap('#btnStart'); pg.wait_for_timeout(300)
                def chk():
                    x=pg.locator('#bEnd').bounding_box(); cxy=[x['x']+x['width']/2,x['y']+x['height']/2]
                    return x['y']+x['height']<=h and pg.evaluate("([a,b])=>{const e=document.elementFromPoint(a,b);return !!e&&e.id==='bEnd'}",cxy)
                r=['lobby/ride '+str(chk())]; 
                if v=='new': pg.screenshot(path=f'{O}/vh_{w}_{m}_a.png')
                if m=='gp': pg.tap('#gpNow'); pg.wait_for_timeout(4200); r.append('race '+str(chk())); pg.screenshot(path=f'{O}/vh_{w}_{m}_b.png')
                if v=='new': pg.tap('#bEnd'); pg.tap('#bEnd'); pg.wait_for_timeout(300); u=pg.locator('#upStrava').bounding_box(); r.append('upload visible '+str(u['y']+u['height']<=h))
                print(v,w,h,m,r); cx.close()
    b.close()
