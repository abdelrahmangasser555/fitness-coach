# Training mode checks on the live app with throwaway IDs only (never the real account).
# Usage: python3 scripts/verify_training.py [mariam|omar|demo]
import time, sys
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
who = sys.argv[1] if len(sys.argv) > 1 else 'mariam'
SID = open(f'/tmp/{who}-sid').read().strip()
errs = []
def shot(pg, n): pg.screenshot(path=f'{OUT}/t-{n}.png'); print('shot', n)
def close_modal(pg):
    for t in ('Keep it going', 'Not now', 'Maybe later'):
        if pg.locator(f'text={t}').count(): pg.get_by_text(t).first.click(); time.sleep(0.6)
def check(cond, what): print(('OK  ' if cond else 'FAIL') + ' ' + what)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL + '#/join/' + SID); time.sleep(9); close_modal(pg)
    pg.goto(URL + '#/today'); time.sleep(3); close_modal(pg)
    check(pg.locator('[data-action=start-training]').count() == 1 and pg.locator('[data-action=take-snap]').count() == 1, 'Start training + Take a snap side by side')
    check(pg.locator('[data-coach-timer]').count() >= 1, 'coach timer pill: ' + (pg.locator('[data-coach-timer]').first.inner_text() if pg.locator('[data-coach-timer]').count() else '-'))
    shot(pg, '1-today')
    pg.click('[data-action=start-training]'); time.sleep(1.2)
    check(pg.locator('[data-place]').count() == 2, 'place picker')
    shot(pg, '2-place')
    pg.click('[data-place=gym]'); time.sleep(1.2)
    n = pg.locator('[data-workout]').count(); check(n >= 6, f'gym workouts: {n}')
    shot(pg, '3-workouts')
    pg.click('[data-workout="gym-push"]'); time.sleep(3)
    check(pg.locator('[data-training]').count() == 1, 'locked training mode')
    check(pg.locator('nav').count() == 0 or not pg.locator('nav').first.is_visible(), 'navigation hidden')
    acts = [pg.locator(f'[data-action={a}]').count() for a in ('food', 'snap', 'finish')]; check(acts == [1, 1, 1], 'only Add food / Take a snap / Finish')
    time.sleep(1.5); shot(pg, '4-training')
    pg.click('[data-eye]'); time.sleep(2.5); check(pg.locator('iframe[src*="youtube"]').count() == 1, 'eye opens YouTube reference'); shot(pg, '5-video')
    pg.keyboard.press('Escape'); time.sleep(0.6)
    if pg.locator('iframe[src*="youtube"]').count(): pg.mouse.click(195, 60); time.sleep(0.8)
    pg.locator('[data-tick]').first.click(); time.sleep(1.2)
    check(pg.locator('[data-rest]').count() == 1, 'rest timer after a set'); shot(pg, '6-rest')
    sk = pg.get_by_text('Skip', exact=False)
    if sk.count(): sk.first.click(); time.sleep(0.6)
    for i in range(1, pg.locator('[data-tick]').count()):
        pg.locator('[data-tick]').nth(i).click(); time.sleep(0.4)
        if pg.get_by_text('Skip', exact=False).count(): pg.get_by_text('Skip', exact=False).first.click(); time.sleep(0.3)
    pg.click('[data-action=finish]'); time.sleep(1.2)
    ta = pg.locator('textarea')
    if ta.count(): ta.first.fill('Trained at the gym near home, phone stayed in the locker.')
    shot(pg, '7-finish')
    pg.click('[data-finish-confirm]'); time.sleep(4)
    check(pg.locator('[data-detail]').count() == 1, 'session detail after finish'); shot(pg, '8-detail')
    pg.goto(URL + '#/train'); time.sleep(3); close_modal(pg)
    check(pg.locator('[data-session]').count() >= 1 and pg.locator('[data-day]').count() >= 1, 'records grouped by day'); shot(pg, '9-records')
    print('errors', errs[:10])
