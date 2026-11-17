# Phase A end-to-end checks on the live app with the DEMO Sync ID only.
import time, subprocess, sys
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
sid = open('/tmp/demo-sid').read().strip()
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
only = sys.argv[1:]
def want(x): return not only or x in only
errs = []
def ctxp(b, w=390, h=844):
    c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
    p = c.new_page(); p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text[:200]))
    return c, p
def close_modal(pg):
    if pg.locator('text=Keep it going').count():
        pg.screenshot(path=f'{OUT}/a-milestone.png'); pg.get_by_text('Keep it going').click(); time.sleep(0.8)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    c, pg = ctxp(b)
    pg.goto(URL + '#/join/' + sid); time.sleep(8)
    pg.goto(URL + '#/today'); time.sleep(3); close_modal(pg)
    print('header gone:', pg.locator('header').count() == 0)
    if want('today'):
        pg.screenshot(path=f'{OUT}/a-today-top.png')
        pg.locator('button:has-text("Office")').first.click(); time.sleep(1.2)
        pg.evaluate("document.querySelector('[class*=Live], body') && 0")
        loc = pg.locator('text=Live status').first; loc.scroll_into_view_if_needed(); pg.evaluate('scrollBy(0,-140)'); time.sleep(0.5)
        pg.screenshot(path=f'{OUT}/a-today-location.png')
        print('location text:', pg.locator("text=I’m currently at the office").count())
    if want('streaks'):
        pg.goto(URL + '#/streaks'); time.sleep(2); close_modal(pg); pg.screenshot(path=f'{OUT}/a-streaks.png')
        pg.evaluate('scrollTo(0, 560)'); time.sleep(0.6); pg.screenshot(path=f'{OUT}/a-streak-calendar.png')
        pg.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(0.6); pg.screenshot(path=f'{OUT}/a-streaks-bottom.png')
    if want('food'):
        pg.goto(URL + '#/food?add=1'); time.sleep(2)
        pg.locator('input[type=file]').first.set_input_files('/tmp/seed/food.jpg'); time.sleep(0.8)
        pg.fill('input[placeholder="e.g. Papa John’s, 2 slices"]', 'Chicken, rice and salad')
        pg.get_by_text('More details (optional)').click(); time.sleep(0.4)
        pg.fill('input[placeholder="kcal"]', '650'); pg.fill('input[placeholder="protein g"]', '45')
        pg.screenshot(path=f'{OUT}/a-food-sheet.png')
        pg.get_by_role('button', name='Save').last.click(); time.sleep(6)
        pg.goto(URL + '#/food'); time.sleep(2); pg.evaluate('scrollTo(0, 380)'); time.sleep(0.5)
        pg.screenshot(path=f'{OUT}/a-food-unverified.png')
        print('pending badge:', pg.locator('text=Pending').count())
    if want('snaps'):
        pg.goto(URL + '#/snaps'); time.sleep(9); pg.screenshot(path=f'{OUT}/a-snap-review.png')
        pg.get_by_text('Turbo').click(); pg.get_by_role('button', name='Play').click(); time.sleep(1.3); pg.screenshot(path=f'{OUT}/a-snap-review-playing.png')
        pg.goto(URL + '#/progress'); time.sleep(3); pg.get_by_text('Snap review').first.scroll_into_view_if_needed(); pg.evaluate('scrollBy(0,-120)'); time.sleep(0.6); pg.screenshot(path=f'{OUT}/a-progress-timeline.png')
    if want('gym'):
        pg.goto(URL + '#/today'); time.sleep(2); close_modal(pg)
        pg.get_by_text('Start training').first.click(); time.sleep(1.2)
        pg.locator('input[type=file][capture]').last.set_input_files('/tmp/seed/gym.jpg'); time.sleep(0.8)
        pg.screenshot(path=f'{OUT}/a-gym-checkin.png')
        pg.get_by_text('Start gym mode').click(); time.sleep(6)
        pg.screenshot(path=f'{OUT}/a-gym-mode.png'); print('gym url', pg.url)
        pg.get_by_text('End session').click(); time.sleep(3); close_modal(pg)
        pg.screenshot(path=f'{OUT}/a-today-after-gym.png')
    if want('settings'):
        pg.goto(URL + '#/settings'); time.sleep(2.5); pg.screenshot(path=f'{OUT}/a-settings-top.png')
        pg.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(0.8)
        pg.get_by_role('button', name='Delete', exact=True).click(); time.sleep(0.5); pg.get_by_text('Yes, continue').click(); time.sleep(0.5)
        pg.fill('input[placeholder=DELETE]', 'DEL'); pg.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(0.6)
        pg.screenshot(path=f'{OUT}/a-settings-account.png')
        print('delete disabled until DELETE typed:', pg.get_by_text('Delete forever').is_disabled())
    c.close()
    if want('onboard'):
        nid = subprocess.check_output(['node', '/workspace/fitness-coach/scripts/coach.mjs', 'new-id']).decode().strip()
        c, pg = ctxp(b)
        pg.goto(URL); time.sleep(4); pg.screenshot(path=f'{OUT}/a-welcome.png')
        pg.goto(URL + '#/join/' + nid); time.sleep(6)
        pg.get_by_text('Female', exact=True).click(); time.sleep(1.2)
        pg.fill('input[placeholder="e.g. Gasser"]', 'Mariam'); pg.screenshot(path=f'{OUT}/a-onboarding-female.png')
        pg.get_by_text('Male', exact=True).click(); time.sleep(1.2); pg.screenshot(path=f'{OUT}/a-onboarding-male.png')
        c.close()
    b.close()
print('errors:', errs[:10])
