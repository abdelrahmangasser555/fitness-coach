# Verifies vertical scrolling, bottom clearance above the nav, location icons and the notifications card on the live app.
import time
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
sid = open('/tmp/demo-sid').read().strip()
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
CHECK = """(() => {
  const nav = document.querySelector('nav.fixed'); const navTop = nav ? nav.getBoundingClientRect().top : innerHeight;
  const main = document.querySelector('main'); const wrap = main && main.querySelector(':scope > div > div') || main;
  let last = null; const all = [...(wrap||document.body).querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.width > 0 && getComputedStyle(e).visibility !== 'hidden' });
  for (const e of all) { if (!last || e.getBoundingClientRect().bottom > last.getBoundingClientRect().bottom) last = e }
  const lb = last ? last.getBoundingClientRect().bottom : 0;
  return { scrollY: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight, navTop: Math.round(navTop), lastBottom: Math.round(lb), ok: lb <= navTop + 0.5, hOverflow: document.documentElement.scrollWidth > innerWidth, text: last ? (last.innerText||last.tagName).slice(0,40) : '' }
})()"""
res = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h) in [(390, 844), (360, 780)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(URL + '#/join/' + sid); time.sleep(7)
        if pg.locator('text=Continue').count():
            pg.fill('input[placeholder="e.g. Gasser"]', 'Demo'); pg.screenshot(path=f'{OUT}/fix-onboarding-{w}.png')
            for _ in range(10):
                if pg.locator('text=Start training').count(): pg.get_by_text('Start training').click(); break
                pg.mouse.wheel(0, 2000); pg.get_by_text('Continue').click(); time.sleep(0.7)
            time.sleep(3)
        for path in ['today', 'food', 'train', 'progress', 'more', 'budget', 'pantry', 'coach', 'settings']:
            pg.goto(URL + '#/' + path); time.sleep(2.5)
            pg.mouse.move(w // 2, h // 2)
            for _ in range(30): pg.mouse.wheel(0, 600); time.sleep(0.05)
            time.sleep(0.8)
            r = pg.evaluate(CHECK); r.update(screen=path, vp=f'{w}x{h}'); res.append(r)
            if w == 390 and path in ('today', 'train', 'settings'): pg.screenshot(path=f'{OUT}/fix-{path}-scrolled-bottom.png')
        if w == 390:
            pg.goto(URL + '#/today'); time.sleep(2.5); pg.evaluate('scrollTo(0,0)'); time.sleep(0.3)
            for loc, label in [('home', 'Home'), ('office', 'Office'), ('out', 'Out')]:
                pg.locator(f'button:has-text("{label}")').first.click(); time.sleep(0.9)
                pg.screenshot(path=f'{OUT}/fix-today-loc-{loc}.png')
            pg.locator('button:has-text("Home")').first.click(); time.sleep(0.9)
            pg.screenshot(path=f'{OUT}/fix-today-top.png')
            print('notify card visible:', pg.locator('text=Enable notifications').first.is_visible())
            # sheet scroll check
            pg.goto(URL + '#/food?add=1'); time.sleep(2)
            sc = pg.locator('.fixed.inset-0 .overflow-y-auto').first
            box = sc.bounding_box(); pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
            for _ in range(10): pg.mouse.wheel(0, 600); time.sleep(0.05)
            time.sleep(0.6)
            print('sheet scroll', pg.evaluate("(()=>{const e=document.querySelector('.fixed.inset-0 .overflow-y-auto');return [e.scrollTop,e.scrollHeight-e.clientHeight]})()"))
            pg.screenshot(path=f'{OUT}/fix-food-sheet-bottom.png')
        print(w, 'errors', errs[:5]); ctx.close()
    # onboarding / welcome on a fresh device
    ctx = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=UA)
    pg = ctx.new_page(); pg.goto(URL); time.sleep(4)
    for _ in range(10): pg.mouse.wheel(0, 600); time.sleep(0.05)
    time.sleep(0.5)
    print('welcome', pg.evaluate("[scrollY, document.documentElement.scrollHeight-innerHeight]"))
    pg.screenshot(path=f'{OUT}/fix-welcome-360.png'); ctx.close()
    # iOS not-installed variant of the card
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
    pg = ctx.new_page(); pg.goto(URL + '#/join/' + sid); time.sleep(7); pg.goto(URL + '#/today'); time.sleep(2.5)
    pg.screenshot(path=f'{OUT}/fix-today-ios-notify.png'); print('ios card text:', pg.locator('text=Home Screen first').first.is_visible()); ctx.close()
    b.close()
for r in res: print(r)
