# Round-2 checks on the live app, throwaway IDs only (never the real account):
# videos (Error 153), detailed calendar, pantry, inline profile edit, named workouts + share/import (2 IDs + a fresh device).
# Usage: python3 scripts/verify_round2.py [steps...]   steps: video calendar pantry profile share
import time, sys, json, subprocess
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
SID = {w: open(f'/tmp/{w}-sid').read().strip() for w in ('demo', 'mariam', 'omar')}
steps = sys.argv[1:] or ['video', 'calendar', 'pantry', 'profile', 'share']
errs = []
def shot(pg, n): pg.screenshot(path=f'{OUT}/r2-{n}.png'); print('shot', n)
def check(c, w): print(('OK  ' if c else 'FAIL') + ' ' + w)
def close_modal(pg):
    for t in ('Keep it going', 'Not now', 'Maybe later'):
        if pg.locator(f'text={t}').count(): pg.get_by_text(t).first.click(); time.sleep(0.6)
def coach(sid, *a): return json.loads(subprocess.check_output(['node', 'scripts/coach.mjs', '--sid', sid, *a]))
def ctx(b):
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg
def login(pg, who):
    pg.goto(URL + '#/join/' + SID[who]); time.sleep(9); close_modal(pg)
    if pg.locator('[data-training]').count(): pg.click('[data-action=finish]'); time.sleep(1); pg.click('[data-finish-confirm]'); time.sleep(3)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    c, pg = ctx(b); login(pg, 'demo')
    if 'video' in steps:
        pg.goto(URL + '#/train'); time.sleep(2.5); pg.click('[data-open-library]'); time.sleep(1.2)
        pg.fill('[data-ex-search]', 'incline push'); time.sleep(0.8)
        pg.locator('[data-lib-ex]').first.locator('button[aria-label*="video" i], button:has(svg.lucide-eye)').first.click(); time.sleep(6)
        fr = pg.frame_locator('iframe[data-yt-embed]')
        body = fr.locator('body').inner_text(timeout=15000)
        check('153' not in body and 'configuration error' not in body.lower(), f'YouTube embed loads without Error 153 (player text: {body[:60]!r})')
        check(pg.locator('iframe[data-yt-embed][referrerpolicy="strict-origin-when-cross-origin"]').count() == 1, 'iframe sends a referrer despite the site-wide no-referrer header')
        shot(pg, '1-video'); pg.keyboard.press('Escape'); time.sleep(0.5)
    if 'calendar' in steps:
        pg.goto(URL + '#/more'); time.sleep(2); check(pg.get_by_text('Detailed calendar').count() >= 1, 'More has Detailed calendar')
        pg.get_by_text('Detailed calendar').first.click(); time.sleep(2)
        check(pg.locator('[data-cal-day]').count() >= 28, 'month grid'); shot(pg, '2-calendar-month')
        pg.click('[data-cal-day="2026-11-17"]'); time.sleep(2.5)
        tl = pg.locator('[data-day-timeline="2026-11-17"]')
        check(tl.count() == 1, 'day timeline opens'); check(pg.get_by_text('At office').count() >= 1 and pg.get_by_text('Went out').count() >= 1, 'home/office/out with times')
        check(pg.locator('[data-tl=meal]').count() >= 1 and pg.locator('[data-tl=snap]').count() >= 1, 'food and snap entries'); check(pg.locator('[data-tl=note]').count() >= 1, 'coach note for the day')
        tl.scroll_into_view_if_needed(); time.sleep(1.5); shot(pg, '3-calendar-day')
        pg.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(1); shot(pg, '3b-calendar-day-bottom')
    if 'pantry' in steps:
        pg.goto(URL + '#/food'); time.sleep(2); pg.click('[data-open-pantry]'); time.sleep(2)
        check(pg.locator('[data-pantry]').count() == 1, 'Food → Pantry'); n0 = pg.locator('[data-pantry-item]').count(); check(n0 >= 5, f'pantry items: {n0}')
        check(pg.locator('[data-recipe]').count() >= 1, 'Cook at home ideas'); shot(pg, '4-pantry')
        pg.locator('[data-pantry-item="Eggs"] [data-plus]').click(); time.sleep(1)
        pg.click('[data-add-pantry]'); time.sleep(1); shot(pg, '5-pantry-add')
        pg.click('[data-seed=milk]'); time.sleep(1.2); pg.keyboard.press('Escape'); time.sleep(0.6)
        if pg.locator('[aria-label=Close]').count() and pg.locator('[data-seed]').count(): pg.locator('[aria-label=Close]').last.click(); time.sleep(0.6)
        check(pg.locator('[data-pantry-item="Milk"]').count() == 1, 'seed item added')
        pg.click('[data-add-pantry]'); time.sleep(0.8); pg.click('[data-add-own]'); time.sleep(0.8)
        pg.fill('[data-item-name]', 'Halawa tahiniya'); pg.fill('[data-item-amount]', '350'); pg.click('[data-unit=g]'); time.sleep(0.4); shot(pg, '6-pantry-own')
        pg.click('[data-item-save]'); time.sleep(2)
        check(pg.locator('[data-pantry-item="Halawa tahiniya"]').count() == 1, 'own item saved')
        pt = coach(SID['demo'], 'pantry'); check(any(i['item'] == 'Halawa tahiniya' and i['text'] == '350 g' for i in pt['items']), 'coach CLI reads the new item'); print('   canMake:', [r['id'] for r in pt['canMake']])
    if 'profile' in steps:
        pg.goto(URL + '#/settings'); time.sleep(2.5); pg.click('[data-edit-profile]'); time.sleep(1)
        check(pg.locator('[data-profile-edit]').count() == 1, 'Edit opens an in-place sheet (no onboarding)')
        w0 = pg.input_value('[data-pf=weight]'); nw = '89.5' if w0 != '89.5' else '90'
        pg.fill('[data-pf=weight]', nw); shot(pg, '7-profile-edit'); pg.click('[data-pf-save]'); time.sleep(2.5)
        check(pg.locator('text=What are we building?').count() == 0 and pg.locator('[data-profile-edit]').count() == 0, 'saved without re-onboarding')
        check(abs(coach(SID['demo'], 'get', 'profile')['weightKg'] - float(nw)) < 0.01, f'profile weight now {nw} in the store')
    if 'share' in steps:
        pg.goto(URL + '#/today'); time.sleep(2); close_modal(pg); pg.click('[data-action=start-training]'); time.sleep(1); pg.click('[data-place=inside]'); time.sleep(1)
        pg.click('[data-workout="inside-own"]'); time.sleep(0.8); check(pg.locator('[data-name-step]').count() == 1, 'Build your own asks for a name first')
        pg.fill('[data-workout-name]', 'Bedroom burner'); shot(pg, '8-name-workout'); pg.click('[data-name-start]'); time.sleep(3)
        pg.click('[data-cat=core]'); time.sleep(0.6); pg.locator('[data-add-ex]').nth(0).click(); time.sleep(0.4); pg.locator('[data-add-ex]').nth(1).click(); time.sleep(0.4)
        pg.click('[data-cat=mine]'); time.sleep(0.6)
        if pg.locator('[data-add-ex]').count(): pg.locator('[data-add-ex]').first.click(); time.sleep(0.4)
        pg.click('[data-lib-done]'); time.sleep(4)
        pg.click('[data-action=finish]'); time.sleep(1); ta = pg.locator('textarea')
        if ta.count(): ta.first.fill('Bedroom session, phone on the bed.')
        pg.click('[data-finish-confirm]'); time.sleep(4)
        pg.goto(URL + '#/train'); time.sleep(3)
        check(pg.locator('[data-template-row="Bedroom burner"]').count() == 1, 'named workout saved under Your workouts'); shot(pg, '9-your-workouts')
        c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=URL.rstrip('/'))
        pg.locator('[data-template-row="Bedroom burner"] [data-share-workout]').click(); time.sleep(4)
        tp = [t for t in coach(SID['demo'], 'get', 'ex:templates') if t['name'] == 'Bedroom burner'][-1]
        check(bool(tp.get('share')), 'share record created'); link = URL + '#/w/' + tp['share']
        clip = pg.evaluate('navigator.clipboard.readText().catch(() => "")'); check(clip == link, 'link copied (no Web Share API in desktop Chrome)')
        n_items = len(tp['items']); print('   items:', [i['name'] for i in tp['items']])
        rec = subprocess.check_output(['curl', '-s', URL + '.herenow/data/ops/' + tp['share'].split('~')[0]]).decode()
        check('Bedroom' not in rec and 'Demo' not in rec, 'stored share record is ciphertext only')
        c.close()
        # second throwaway account opens the link
        c2, pg2 = ctx(b); login(pg2, 'mariam'); pg2.goto(link); time.sleep(8)
        check(pg2.locator('[data-template-row="Bedroom burner"]').count() == 1, 'mariam: imported into her workouts'); shot(pg2, '10-imported-mariam')
        mt = [t for t in coach(SID['mariam'], 'get', 'ex:templates') if t['name'] == 'Bedroom burner']
        check(len(mt) == 1 and len(mt[0]['items']) == n_items, 'mariam: template with all exercises in her store')
        pg2.goto(link); time.sleep(7); check(len([t for t in coach(SID['mariam'], 'get', 'ex:templates') if t['name'] == 'Bedroom burner']) == 1, 'opening the link again does not duplicate')
        pg2.click('[data-start-template="Bedroom burner"]'); time.sleep(3); check(pg2.locator('[data-training]').count() == 1 and pg2.locator('[data-ex-strip], [data-add-exercise]').count() >= 1, 'mariam can start it'); shot(pg2, '11-mariam-session')
        pg2.click('[data-action=finish]'); time.sleep(1); pg2.click('[data-finish-confirm]'); time.sleep(3); c2.close()
        # fresh device, no account: onboarding first, then import
        c3, pg3 = ctx(b); pg3.goto(link); time.sleep(5); shot(pg3, '12-fresh-welcome')
        pg3.get_by_text('Create my profile').click(); time.sleep(5)
        if pg3.locator('input[placeholder="e.g. Gasser"]').count(): pg3.fill('input[placeholder="e.g. Gasser"]', 'Fresh Tester')
        if pg3.get_by_text('Male', exact=True).count(): pg3.get_by_text('Male', exact=True).first.click(); time.sleep(0.5)
        for _ in range(14):
            if pg3.locator('text=Start training').count(): pg3.get_by_text('Start training').last.click(); break
            pg3.mouse.wheel(0, 2000); pg3.get_by_text('Continue').last.click(); time.sleep(0.8)
        time.sleep(9); close_modal(pg3)
        fresh = pg3.evaluate("localStorage.getItem('fc.sid')")
        check(pg3.locator('[data-template-row="Bedroom burner"]').count() == 1, 'fresh device: onboarding, then the workout is imported'); shot(pg3, '13-fresh-imported')
        open('/tmp/fresh-sid', 'w').write(fresh or ''); c3.close()
    print('errors', errs[:10])
