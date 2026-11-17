import sys, time
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
sid = open('/tmp/demo-sid').read().strip()
out = '/workspace/fitness-coach/screenshots'
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36')
    pg = ctx.new_page()
    pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.on('pageerror', lambda e: errs.append(str(e)))
    mode = sys.argv[1] if len(sys.argv) > 1 else 'main'
    if mode == 'upload': pass
    elif mode == 'welcome':
        pg.goto(URL); time.sleep(3); pg.screenshot(path=f'{out}/00-welcome.png')
        pg.goto(URL + '#/join/' + open('/home/box/.fitness-coach/config.json').read().split('"sid":"')[1].split('"')[0]); time.sleep(6)
        pg.screenshot(path=f'{out}/01-onboarding.png')
        for i in range(3):
            pg.get_by_text('Continue').click(); time.sleep(0.8)
        pg.screenshot(path=f'{out}/02-onboarding-week.png')
        pg.get_by_text('Continue').click(); time.sleep(0.8)
        pg.screenshot(path=f'{out}/03-onboarding-gym.png')
    elif mode == 'main':
        pg.goto(URL + '#/join/' + sid); time.sleep(7)
        for name, path in [('today', 'today'), ('food', 'food'), ('train', 'train'), ('progress', 'progress'), ('budget', 'budget')]:
            pg.goto(URL + '#/' + path); time.sleep(3.5)
            pg.screenshot(path=f'{out}/{name}.png')
            pg.screenshot(path=f'{out}/{name}-full.png', full_page=True)
        sw = pg.evaluate("navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))")
        man = pg.evaluate("fetch('manifest.webmanifest').then(r=>r.json()).then(j=>j.name)")
        ow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth")
        print('sw active', sw, 'manifest', man, 'horizontal overflow', ow)
    print('errors', errs[:10])
    b.close()

def upload_test():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo')
        pg = ctx.new_page(); e2 = []
        pg.on('pageerror', lambda e: e2.append(str(e)))
        pg.goto(URL + '#/join/' + sid); time.sleep(7)
        pg.goto(URL + '#/food?add=1'); time.sleep(2)
        pg.set_input_files('input[type=file]', '/workspace/fitness-icons/characters/food-photo.jpg')
        pg.fill('textarea', 'Chicken shawarma plate + tahini')
        pg.screenshot(path='/tmp/sheet.png'); pg.locator('button:has-text("Outside")').first.click(); time.sleep(0.3)
        pg.get_by_text('Save meal').click()
        pg.wait_for_selector('text=Chicken shawarma plate', timeout=60000); time.sleep(4)
        pg.screenshot(path=f'{out}/food-after-upload.png')
        pg.goto(URL + '#/progress'); time.sleep(6)
        pg.screenshot(path=f'{out}/progress.png'); pg.screenshot(path=f'{out}/progress-full.png', full_page=True)
        print('upload errors', e2)
        b.close()
if len(sys.argv) > 1 and sys.argv[1] == 'upload': upload_test()
