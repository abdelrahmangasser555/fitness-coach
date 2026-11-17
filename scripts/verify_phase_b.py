# Phase B checks on the live app with DEMO + throwaway IDs only (never the real account).
import time, re, sys
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
SIDS = {k: open(f'/tmp/{k}-sid').read().strip() for k in ('demo', 'mariam', 'omar')}
errs = []
def shot(pg, n): pg.screenshot(path=f'{OUT}/b-{n}.png'); print('shot', n)
def close_modal(pg):
    for t in ('Keep it going', 'Not now'):
        if pg.locator(f'text={t}').count(): pg.get_by_text(t).first.click(); time.sleep(0.6)
def login(b, who):
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA, permissions=['clipboard-read', 'clipboard-write'])
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(f'{who}: {e}'))
    pg.on('dialog', lambda d: d.accept())
    pg.goto(URL + '#/join/' + SIDS[who]); time.sleep(8); return pg
def code_of(pg):
    pg.goto(URL + '#/together'); time.sleep(4); close_modal(pg)
    m = re.search(r'FC-[A-Z0-9]{5}-[A-Z0-9]{5}', pg.inner_text('body')); return m.group(0) if m else None
def go(pg, r, wait=4): pg.goto(URL + '#/' + r); time.sleep(wait); close_modal(pg)
step = sys.argv[1] if len(sys.argv) > 1 else 'all'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    D, M, O = login(b, 'demo'), login(b, 'mariam'), login(b, 'omar')
    cd, cm, co = code_of(D), code_of(M), code_of(O); print('codes', cd, cm, co)
    shot(D, 'together-top')
    if step == 'couple2':
        D.reload(); time.sleep(10); go(D, 'today', 6); shot(D, 'couples-today')
        h = D.locator('text=Head-to-head').first
        if h.count(): h.scroll_into_view_if_needed(); D.evaluate('scrollBy(0,-60)'); time.sleep(0.6)
        shot(D, 'head-to-head'); D.evaluate('scrollBy(0, 700)'); time.sleep(0.5); shot(D, 'head-to-head-2')
        D.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(0.5); shot(D, 'couples-shared-details')
        go(M, 'together', 4); t = M.locator('text=Partner privacy').first
        if t.count(): t.scroll_into_view_if_needed(); M.evaluate('scrollBy(0,-80)'); time.sleep(0.5)
        shot(M, 'privacy-toggles')
    if step in ('all', 'privacy'):
        go(M, 'together', 4); t = M.locator('text=Partner privacy').first; t.scroll_into_view_if_needed(); M.evaluate('scrollBy(0, 330)'); time.sleep(0.4)
        # couple rows: 0 streaks, 1 gym, 2 food, 3 location, 4 snaps, 5 weight -> make sure: streaks on, food off, snaps+weight on
        want = {0: True, 2: False, 4: True, 5: True}
        for i, on in want.items():
            sw = M.locator('[role=switch]').nth(i)
            if (sw.get_attribute('aria-checked') == 'true') != on: sw.click(); time.sleep(1.5)
        time.sleep(4); M.locator('text=Partner privacy').first.scroll_into_view_if_needed(); M.evaluate('scrollBy(0,-10)'); time.sleep(0.5); shot(M, 'privacy-toggles')
        time.sleep(4); D.reload(); time.sleep(12); go(D, 'today', 4)
        x = D.locator('text=latest snap').first; time.sleep(0)
        if x.count(): x.scroll_into_view_if_needed(); D.evaluate('scrollBy(0,-120)'); time.sleep(0.5)
        else: print('no partner snap card')
        shot(D, 'privacy-effect')
    if step in ('all', 'couple'):
        # same-gender: demo (male) -> omar (male)
        D.fill('input[placeholder="FC-XXXXX-XXXXX"]', co); D.get_by_role('button', name=re.compile('Link partner')).click(); time.sleep(6)
        D.locator('input[placeholder="FC-XXXXX-XXXXX"]').scroll_into_view_if_needed(); shot(D, 'same-gender-reject')
        print('reject text:', D.inner_text('body')[:0] or [l for l in D.inner_text('body').split('\n') if 'man and a woman' in l or 'same' in l.lower()][:2])
        D.fill('input[placeholder="FC-XXXXX-XXXXX"]', cm); D.get_by_role('button', name=re.compile('Link partner')).click(); time.sleep(6)
        go(M, 'today', 3); M.get_by_role('button', name=re.compile('Accept')).first.wait_for(timeout=60000); time.sleep(1); shot(M, 'request-banner')
        M.get_by_role('button', name=re.compile('Accept')).first.click(); time.sleep(8)
        go(M, 'today', 10); D.reload(); time.sleep(10); close_modal(D); go(D, 'today', 6)
        shot(D, 'couples-today')
        h = D.locator('text=Head-to-head').first
        if h.count(): h.scroll_into_view_if_needed(); D.evaluate('scrollBy(0,-60)'); time.sleep(0.6)
        shot(D, 'head-to-head')
        D.evaluate('scrollBy(0, 700)'); time.sleep(0.5); shot(D, 'head-to-head-2')
        D.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(0.5); shot(D, 'couples-shared-details')
        shot(M, 'couples-today-her-view')
        # privacy: Mariam hides food
        go(M, 'together', 4)
        t = M.locator('text=Partner privacy').first
        if t.count(): t.scroll_into_view_if_needed(); M.evaluate('scrollBy(0,-80)'); time.sleep(0.5)
        shot(M, 'privacy-toggles')
    if step in ('all', 'family'):
        go(D, 'together', 4)
        D.locator('input[placeholder="e.g. Captain Nour"]').fill('Captain Nour'); D.get_by_role('button', name='Save').last.click(); time.sleep(3)
        D.locator('input[placeholder="e.g. Captain Nour"]').scroll_into_view_if_needed(); D.evaluate('scrollBy(0,-200)'); time.sleep(0.5); shot(D, 'coach-name')
        go(M, 'together', 3); M.locator('input[placeholder="e.g. Captain Nour"]').fill('Coach Salma'); M.get_by_role('button', name='Save').last.click(); time.sleep(2)
        go(O, 'together', 3); O.locator('input[placeholder="e.g. Captain Nour"]').fill('Coach Zizo'); O.get_by_role('button', name='Save').last.click(); time.sleep(2)
        go(D, 'together', 3)
        if D.locator('input[placeholder="FAM-XXXX-XXXX-XXXX"]').count():
            D.locator('input[placeholder$="family"]').fill('The Gassers'); D.get_by_role('button', name=re.compile('Create')).click(); time.sleep(6)
        fam = re.search(r'FAM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}', D.inner_text('body')).group(0); print('family', fam)
        for X in (M, O):
            go(X, 'together', 3)
            if X.locator('input[placeholder="FAM-XXXX-XXXX-XXXX"]').count():
                X.fill('input[placeholder="FAM-XXXX-XXXX-XXXX"]', fam); X.get_by_role('button', name='Join').click(); time.sleep(6)
            else: print('already in a family')
        go(M, 'today', 8); go(O, 'today', 8); go(D, 'together', 10)
        t = D.locator('text=Family mode').first
        if t.count(): t.scroll_into_view_if_needed(); D.evaluate('scrollBy(0,-60)'); time.sleep(0.5)
        shot(D, 'family-settings')
        go(D, 'today', 10); shot(D, 'family-wheel')
        av = D.locator('[data-code]')
        print('wheel members', av.count())
        if av.count() > 1:
            av.nth(1).click(); time.sleep(1.5); shot(D, 'family-member-card')
            D.evaluate('scrollTo(0, document.body.scrollHeight)'); time.sleep(0.5); shot(D, 'family-member-card-2')
        if av.count() > 2: av.nth(2).click(); time.sleep(1.5); shot(D, 'family-member-3')
        go(D, 'coach', 3); shot(D, 'coach-notes-name')
    print('errors', errs[:10])
