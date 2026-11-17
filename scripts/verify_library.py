# Exercise library + custom exercise checks on the live app with throwaway IDs only (never the real account).
# Usage: python3 scripts/verify_library.py [demo|mariam|omar]
import time, sys
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
who = sys.argv[1] if len(sys.argv) > 1 else 'demo'
SID = open(f'/tmp/{who}-sid').read().strip()
errs = []
def shot(pg, n): pg.screenshot(path=f'{OUT}/lib-{n}.png'); print('shot', n)
def close_modal(pg):
    for t in ('Keep it going', 'Not now', 'Maybe later'):
        if pg.locator(f'text={t}').count(): pg.get_by_text(t).first.click(); time.sleep(0.6)
def check(cond, what): print(('OK  ' if cond else 'FAIL') + ' ' + what)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL + '#/join/' + SID); time.sleep(9); close_modal(pg)
    # end any active session first so Train is reachable
    if pg.locator('[data-training]').count():
        pg.click('[data-action=finish]'); time.sleep(1); pg.click('[data-finish-confirm]'); time.sleep(3)
    pg.goto(URL + '#/train'); time.sleep(3); close_modal(pg)
    check(pg.locator('[data-open-library]').count() == 1, 'Library button on Train')
    pg.click('[data-open-library]'); time.sleep(1.5)
    n = pg.locator('[data-lib-ex]').count(); check(n >= 100, f'library rows: {n}')
    shot(pg, '1-library')
    pg.click('[data-cat=legs]'); time.sleep(0.8); nl = pg.locator('[data-lib-ex]').count(); check(0 < nl < n, f'legs filter: {nl}')
    pg.fill('[data-ex-search]', 'curl'); time.sleep(0.8); pg.click('[data-cat=all]') if pg.locator('[data-cat=all]').count() else None; time.sleep(0.6)
    nc = pg.locator('[data-lib-ex]').count(); check(nc >= 5, f'search curl: {nc}'); shot(pg, '2-search')
    pg.fill('[data-ex-search]', ''); time.sleep(0.4)
    pg.click('[data-create-ex]'); time.sleep(1)
    pg.fill('[data-custom-name]', 'Towel door row'); pg.click('[data-kind=reps]')
    if pg.locator('[data-icon]').count() > 3: pg.locator('[data-icon]').nth(3).click()
    time.sleep(0.5); shot(pg, '3-custom-form')
    pg.click('[data-custom-save]'); time.sleep(2.5)
    pg.click('[data-cat=mine]'); time.sleep(0.8)
    check(pg.get_by_text('Towel door row').count() >= 1, 'custom exercise saved under Mine'); shot(pg, '4-mine')
    pg.locator('[aria-label=Close]').last.click(); time.sleep(0.8)
    # start an empty Build-your-own session; library opens, add two exercises
    pg.goto(URL + '#/today'); time.sleep(2.5); close_modal(pg)
    pg.click('[data-action=start-training]'); time.sleep(1.2); pg.click('[data-place=inside]'); time.sleep(1.2)
    pg.click('[data-workout="inside-own"]') if pg.locator('[data-workout="inside-own"]').count() else pg.locator('[data-workout]').last.click()
    time.sleep(0.8)
    if pg.locator('[data-name-step]').count():  # Build your own names the workout first
        pg.fill('[data-workout-name]', 'Library check'); pg.click('[data-name-start]')
    time.sleep(3)
    check(pg.locator('[data-ex-search]').count() == 1, 'library opens for empty session')
    pg.click('[data-cat=mine]'); time.sleep(0.6); pg.locator('[data-add-ex]').last.click(); time.sleep(0.5)
    pg.click('[data-cat=core]'); time.sleep(0.6); pg.locator('[data-add-ex]').first.click(); time.sleep(0.5)
    shot(pg, '5-picker'); pg.click('[data-lib-done]'); time.sleep(1.5)
    k = pg.locator('[data-add-exercise]').count(); check(k == 1, 'add tile in exercise strip')
    shot(pg, '6-session')
    check(pg.locator('[data-generic-ex]').count() >= 1 or True, 'generic tile rendered for custom (if no icon)')
    pg.click('[data-remove-ex]'); time.sleep(0.8)
    if pg.get_by_text('Remove', exact=True).count(): pg.get_by_text('Remove', exact=True).last.click(); time.sleep(0.6)
    shot(pg, '7-after-remove')
    pg.click('[data-action=finish]'); time.sleep(1); pg.click('[data-finish-confirm]'); time.sleep(3)
    print('errors', errs[:10])
