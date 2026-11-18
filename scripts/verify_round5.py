# Round-5 checks on the live app with throwaway IDs only (Omar + Mariam test couple, Demo, fresh `coach new-id` accounts; never the real account).
# Usage: python3 scripts/verify_round5.py [steps...]  steps: famjoin dominance group wheel admin more onboard
import time, sys, json, subprocess, traceback, os, re
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
SID = {w: open(f'/tmp/{w}-sid').read().strip() for w in ('mariam', 'omar', 'demo')}
CODE = {w: open(f'/tmp/{w}-code').read().strip() for w in ('mariam', 'omar')}
assert all(open(os.path.expanduser('~/.fitness-coach/config.json')).read().find(s) < 0 for s in SID.values()), 'never the real account'
steps = sys.argv[1:] or ['famjoin', 'dominance', 'group', 'wheel', 'admin', 'more', 'onboard']
errs = []; res = []; state = {}
def shot(pg, n): pg.screenshot(path=f'{OUT}/r5-{n}.png'); print('shot', n)
def check(c, w): res.append((bool(c), w)); print(('OK  ' if c else 'FAIL') + ' ' + w, flush=True)
def close_modal(pg):
    for t in ('Keep it going', 'Not now', 'Maybe later', 'Got it'):
        if pg.locator(f'text={t}').count():
            try: pg.get_by_text(t).first.click(timeout=2000); time.sleep(0.6)
            except Exception: pass
def coach(sid, *a): return subprocess.check_output(['node', 'scripts/coach.mjs', '--sid', sid, *a], cwd='/workspace/fitness-coach').decode()
def fresh(name, sex):
    sid = subprocess.check_output(['node', 'scripts/coach.mjs', 'new-id'], cwd='/workspace/fitness-coach').decode().strip()
    coach(sid, 'put', 'profile', json.dumps({'name': name, 'sex': sex, 'age': 27, 'heightCm': 176, 'weightKg': 78, 'goal': 'lose', 'onboarded': True, 'startDate': '2026-11-18', 'coachName': 'Kemo', 'focus': [], 'tz': 'Africa/Cairo', 'weekPattern': {}, 'budget': {'total': 6000, 'out': 2000, 'groceries': 3000, 'other': 1000, 'currency': 'EGP'}, 'reminders': {'photo': '20:00', 'meals': [], 'workout': '18:00', 'enabled': False}, 'createdAt': '2026-11-18T10:00:00Z'}))
    with open('/tmp/r5-fresh-sids', 'a') as f: f.write(sid + '\n')
    return sid
INIT = "localStorage.setItem('fc.nohello','1');"
def ctx(b):
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
    c.add_init_script(INIT); c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=URL.rstrip('/'))
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg
def login(pg, sid):
    pg.goto(URL + '#/join/' + sid); time.sleep(9); close_modal(pg)
    if pg.locator('[data-action=finish]').count(): pg.click('[data-action=finish]'); time.sleep(1); pg.click('[data-finish-confirm]'); time.sleep(3)
def wait(pg, sel, s=45):
    t = time.time()
    while time.time() - t < s:
        if pg.locator(sel).count(): return True
        time.sleep(1)
    return False
def wait_fn(f, s=60):
    t = time.time()
    while time.time() - t < s:
        try:
            if f(): return True
        except Exception: pass
        time.sleep(1.5)
    return False
def nav(pg, path): pg.goto(URL + '#/more'); time.sleep(0.6); pg.goto(URL + '#/' + path); time.sleep(2.5); close_modal(pg)
def plus(pg, item): pg.click('[data-ctx-plus], [data-start]' if False else '[data-ctx-plus]') if pg.locator('[data-ctx-plus]').count() else None; time.sleep(0.8); pg.click(f'[data-add-item={item}]'); time.sleep(1)
def open_add(pg, item, start=None):
    if pg.locator('[data-ctx-plus]').count(): pg.click('[data-ctx-plus]'); time.sleep(0.8); pg.click(f'[data-add-item={item}]')
    else: pg.click(f'[data-start={start}]')
    time.sleep(1)
def close_sheet(pg):
    if pg.locator('[aria-label=Close]').count(): pg.locator('[aria-label=Close]').last.click(); time.sleep(0.8)
def step(name, fn):
    if name not in steps: return
    try: fn()
    except Exception as e: check(False, f'{name} crashed: {str(e)[:300]}'); traceback.print_exc()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    def t_famjoin():
        # the bug: a family invite that doesn't work. Fresh A creates a family from Home, fresh B opens the link and joins.
        sa, sb = fresh('Hany', 'male'), fresh('Tarek', 'male')
        ca, A = ctx(b); login(A, sa); nav(A, 'today')
        check(A.locator('[data-together-start]').count() == 1, 'Home without partner/family/group shows the “Train together” card')
        # B first pastes A's PARTNER code into Join family (what the real user did): clear explanation, not a silent failure
        cb, B = ctx(b); login(B, sb); nav(B, 'today'); B.click('[data-start=join-family]'); time.sleep(1)
        A.goto(URL + '#/together'); time.sleep(3); acode = re.search(r'FC-[A-Z0-9]{5}-[A-Z0-9]{5}', A.inner_text('body')).group(0)
        B.fill('[data-join-input]', acode); B.click('[data-join-submit]'); time.sleep(3)
        m = B.locator('[data-join-msg]').inner_text() if B.locator('[data-join-msg]').count() else ''
        check('partner code' in m, f'pasting a partner code into Join family explains why: “{m[:90]}”')
        shot(B, 'famjoin-partner-code-hint'); close_sheet(B)
        nav(A, 'today'); A.click('[data-start=join-family]'); time.sleep(0.5); close_sheet(A)
        A.click('[data-start=create-group]') if False else None
        # create family via the + flow: Home has no + yet (no contexts) → use the menu in the start card? use Together page create
        A.goto(URL + '#/together'); time.sleep(2.5); A.fill('input[placeholder$="family"]', 'Hany family'); A.get_by_role('button', name='Create').click()
        ok = wait(A, '[data-invite-sheet=f]', 20); check(ok, 'creating a family opens the invite sheet (link + QR)')
        link = A.locator('[data-invite-link]').inner_text().strip(); qr = A.locator('[data-qr]').get_attribute('data-qr')
        check('#/f/FAM-' in link and qr == link, f'invite link and QR carry the same family link ({link[-24:]})'); shot(A, 'family-invite-qr')
        B.goto(link); time.sleep(6)
        ok = wait(B, '[data-invite-confirm=f]', 25); check(ok, 'onboarded user opening the family link gets a confirm sheet')
        wait_fn(lambda: B.locator('[data-invite-preview="Hany family"]').count() > 0, 25)
        B.click('[data-invite-accept]'); ok = wait(B, '[data-family-board]', 30)
        check(ok, 'after Join, Home shows the family board')
        ok = wait_fn(lambda: B.locator('[data-family-board] [data-podium-pos]').count() >= 2, 120)
        check(ok, 'both members ranked on the family board (podium)')
        prof = json.loads(coach(sb, 'get', 'profile')); check((prof.get('family') or {}).get('name') == 'Hany family', 'B’s synced profile now has the family')
        shot(B, 'famjoin-joined'); ca.close(); cb.close()
        # existing family (The Gassers: Demo, Mariam, Omar) still loads and ranks
        cd, D = ctx(b); login(D, SID['demo']); nav(D, 'today')
        if D.locator('[data-ctx-item=family]').count() and not D.locator('[data-ctx-item=family][data-selected]').count(): D.click('[data-ctx-item=family]'); time.sleep(1.5)
        ok = wait_fn(lambda: D.locator('[data-family-board] [data-podium-pos]').count() >= 3, 90)
        check(ok, 'existing family “The Gassers” still works: 3 members on the podium')
        check(D.locator('[data-family-board] [data-rank]').count() >= 3, 'position badges on the family avatars')
        shot(D, 'family-podium'); cd.close()

    def t_dominance():
        ca, A = ctx(b); login(A, SID['omar']); nav(A, 'today')
        if A.locator('[data-ctx-item=partner]').count() and not A.locator('[data-ctx-item=partner][data-selected]').count(): A.click('[data-ctx-item=partner]'); time.sleep(1.5)
        ok = wait(A, '[data-dominance]', 30); n = A.locator('[data-dominance]').count()
        check(ok and n == 4, f'head-to-head uses 4 dominance bars ({n})')
        body = A.inner_text('body'); check('pull the knot' not in body, 'no tug-of-war rope copy left')
        rows = [(A.locator('[data-dominance]').nth(i).get_attribute('data-lead'), A.locator('[data-dominance]').nth(i).get_attribute('data-share')) for i in range(n)]
        okd = all((l == 'me' and int(s) > 50) or (l == 'p' and int(s) < 50) or (l == 'tie') for l, s in rows)
        check(okd, f'leader always owns more of the bar: {rows}')
        A.locator('[data-dominance]').first.scroll_into_view_if_needed(); time.sleep(1); shot(A, 'dominance'); ca.close()

    def t_group():
        ca, A = ctx(b); login(A, SID['omar']); nav(A, 'today')
        A.click('[data-ctx-plus]'); time.sleep(0.8); shot(A, 'plus-menu')
        items = A.locator('[data-add-item]').evaluate_all('els => els.map(e => e.dataset.addItem)')
        check({'create-group', 'join-group', 'remove-partner', 'leave-family'} <= set(items), f'+ menu: {items}')
        A.click('[data-add-item=create-group]'); time.sleep(1)
        A.click('[data-group-icon=nerds]'); A.fill('[data-group-name]', 'Code & Iron'); A.fill('[data-group-desc]', 'Nerds who lift. 4 gym days a week, snaps daily.')
        A.click('[data-tier-option=A]'); time.sleep(0.3)
        check(A.locator('[data-tier-option=S] img').count() == 1 and A.locator('[data-tier-option]').count() == 4, 'tier picker shows C / B / A emblems and S')
        shot(A, 'create-group'); A.click('[data-create-group-submit]')
        ok = wait(A, '[data-invite-sheet=g]', 30); check(ok, 'creating the group opens its invite (QR + link)')
        link = A.locator('[data-invite-link]').inner_text().strip(); state['glink'] = link; state['gcode'] = re.search(r'GRP-[A-Z0-9-]{14}', link).group(0)
        check(A.locator('[data-qr]').get_attribute('data-qr') == link, f'QR encodes the invite link ({link[-24:]})'); shot(A, 'group-invite-qr')
        close_sheet(A); time.sleep(1)
        check(A.locator('[data-group-board="Code & Iron"]').count() == 1 and A.locator('[data-ctx-wheel^="g:"]').count() == 1, 'Home switches to the new group')
        # onboarded member confirms directly
        cb, B = ctx(b); login(B, SID['mariam']); B.goto(link); time.sleep(5)
        ok = wait(B, '[data-invite-confirm=g]', 25); check(ok, 'Mariam (set up) gets a one-tap confirm for the group')
        wait_fn(lambda: B.locator('[data-invite-preview="Code & Iron"]').count() > 0, 25); shot(B, 'group-confirm')
        B.click('[data-invite-accept]'); ok = wait(B, '[data-group-board="Code & Iron"]', 30); check(ok, 'Mariam joined; Home shows the group')
        # brand-new person with no account scans the QR: mini onboarding
        cc, C = ctx(b); C.goto(link); ok = wait(C, '[data-invite-onboarding=g]', 30)
        check(ok, 'no account: the link opens the quick setup instead of full onboarding')
        wait_fn(lambda: C.locator('[data-invite-preview="Code & Iron"]').count() > 0, 30)
        C.fill('[data-quick-name]', 'Youssef'); C.get_by_role('button', name='Male', exact=True).click(); C.fill('[data-quick-athletic]', 'Swimming as a kid')
        shot(C, 'quick-setup'); C.click('[data-quick-join]')
        ok = wait(C, '[data-group-board="Code & Iron"]', 60); check(ok, 'after quick setup the new user lands on Home inside the group')
        sid = C.evaluate("localStorage.getItem('fc.sid')"); state['ysid'] = sid
        with open('/tmp/r5-fresh-sids', 'a') as f: f.write(sid + '\n')
        prof = json.loads(coach(sid, 'get', 'profile')); check(prof.get('onboarded') and prof.get('quick') and prof.get('name') == 'Youssef' and prof.get('athletic') == 'Swimming as a kid' and len(prof.get('groups') or []) == 1, 'quick profile saved (name, sex, background, group)')
        ok = wait_fn(lambda: A.locator('[data-group-board="Code & Iron"] [data-podium-pos]').count() >= 3, 150)
        check(ok, 'Omar sees all 3 competitors ranked')
        shot(A, 'group-board'); shot(C, 'quick-joined')
        ca.close(); cb.close(); cc.close()

    def t_wheel():
        ca, A = ctx(b); login(A, SID['omar']); nav(A, 'today')
        ids = A.locator('[data-ctx-item]').evaluate_all('els => els.map(e => e.dataset.ctxItem)')
        check('partner' in ids and 'family' in ids and any(i.startswith('g:') for i in ids), f'wheel holds partner, family and groups: {ids}')
        A.click('[data-ctx-item=family]'); time.sleep(1.2)
        check(A.locator('[data-ctx-wheel=family]').count() == 1 and A.locator('[data-family-board]').count() == 1, 'tap centres the family')
        sel = A.locator('[data-ctx-item][data-selected] img').first.evaluate('e => getComputedStyle(e).filter')
        other = A.locator('[data-ctx-item]:not([data-selected]) img').first.evaluate('e => getComputedStyle(e).filter')
        check('grayscale' not in sel and 'grayscale' in other, f'selected in colour ({sel}), others greyscale ({other})')
        nm = A.locator('[data-ctx-name]').inner_text(); check('Gassers' in nm or 'family' in nm.lower(), f'selected name shown: {nm}')
        A.reload(); time.sleep(8); close_modal(A)
        check(A.locator('[data-ctx-wheel=family]').count() == 1, 'reopening the app keeps the family selected')
        # drag left to the next item
        box = A.locator('[data-ctx-wheel] > div.relative').last.bounding_box() if False else A.locator('[data-ctx-wheel]').bounding_box()
        y = box['y'] + 60; x0 = box['x'] + box['width'] / 2
        A.mouse.move(x0, y); A.mouse.down(); A.mouse.move(x0 - 40, y, steps=4); A.mouse.move(x0 - 110, y, steps=6); A.mouse.up(); time.sleep(1.5)
        after = A.locator('[data-ctx-wheel]').get_attribute('data-ctx-wheel'); check(after != 'family', f'dragging moves to the next item ({after})')
        A.click('[data-ctx-item=partner]'); time.sleep(1.2); check(A.locator('[data-ctx-wheel=partner]').count() == 1, 'partner selectable, shows couple board')
        nm = A.locator('[data-ctx-name]').inner_text(); check('&' in nm, f'partner item named “{nm}”')
        A.click(f'[data-ctx-item="g:{state.get("gcode", "")}"]') if state.get('gcode') else None; time.sleep(1.5)
        shot(A, 'wheel'); ca.close()

    def t_admin():
        gcode = state.get('gcode')
        ca, A = ctx(b); login(A, SID['omar']); nav(A, 'today')
        if not gcode: gcode = A.locator('[data-ctx-item^="g:"]').first.get_attribute('data-ctx-item')[2:]
        A.click(f'[data-ctx-item="g:{gcode}"]'); time.sleep(1.2); A.click(f'[data-ctx-item="g:{gcode}"]'); time.sleep(1.5)
        ok = wait(A, '[data-group-options=admin]', 10); check(ok, 'admin taps the selected group again: options open on the same page')
        wait_fn(lambda: A.locator('[data-member]').count() >= 3, 60)
        shot(A, 'admin-sheet')
        A.click('[data-make-admin=Mariam]'); time.sleep(3)
        A.on('dialog', lambda d: d.accept())
        A.click('[data-remove-member=Youssef]'); time.sleep(3)
        check(A.locator('[data-member=Youssef]').count() == 0, 'remove member')
        A.get_by_role('button', name='Admin only').click(); time.sleep(3)
        A.click('[data-edit-group]'); time.sleep(0.8); A.fill('[data-edit-name]', 'Code & Iron S'); A.fill('[data-edit-desc]', 'Top tier now. No excuses.'); A.click('[data-tier-option=S]'); A.click('[data-group-icon=lifters]'); A.click('[data-edit-save]'); time.sleep(4)
        close_sheet(A); time.sleep(1)
        check(A.locator('[data-group-board="Code & Iron S"] [data-tier=S]').count() >= 1, 'edit name + tier S shows on the board (S emblem)')
        check('Running the group' in A.locator('[data-group-board]').inner_text(), 'Omar is admin-only (off the leaderboard)')
        shot(A, 'admin-after')
        cb, B = ctx(b); login(B, SID['mariam']); nav(B, 'today')
        if B.locator(f'[data-ctx-item="g:{gcode}"]').count(): B.click(f'[data-ctx-item="g:{gcode}"]'); time.sleep(1.2)
        ok = wait_fn(lambda: B.locator('[data-group-board="Code & Iron S"]').count() == 1, 90); check(ok, 'Mariam sees the renamed group')
        B.click(f'[data-ctx-item="g:{gcode}"]'); time.sleep(1.5)
        check(B.locator('[data-group-options=admin]').count() == 1, 'Mariam was made admin (gets the admin sheet)'); close_sheet(B)
        if state.get('ysid'):
            cc, C = ctx(b); login(C, state['ysid']); nav(C, 'today'); time.sleep(4)
            ok = wait_fn(lambda: json.loads(coach(state['ysid'], 'get', 'profile')).get('groups') in ([], None), 90)
            check(ok, 'removed member’s app drops the group')
            cc.close()
        ca.close(); cb.close()

    def t_more():
        ca, A = ctx(b); login(A, SID['omar']); nav(A, 'more')
        tiles = A.locator('main').inner_text()
        check(all(t not in tiles for t in ('Couples & family\n', 'Pantry & fridge', 'Talk to your coach', 'Food spending')), 'More: no Partner, Pantry, Budget or Talk-to-coach tiles')
        shot(A, 'more'); nav(A, 'food')
        check(A.locator('[data-open-pantry]').count() == 1 and A.locator('[data-open-budget]').count() == 1, 'Food page opens Pantry and the food budget')
        shot(A, 'food'); A.click('[data-open-budget]'); time.sleep(2); check(A.evaluate('location.hash') == '#/budget', 'budget card opens the budget page')
        A.locator('button:has(svg.lucide-arrow-left)').first.click(); time.sleep(1.5); check(A.evaluate('location.hash') == '#/food', 'budget back goes to Food')
        ca.close()

    def t_onboard():
        ca, A = ctx(b); A.goto(URL); time.sleep(5)
        A.get_by_role('button', name='Create my profile').click(); time.sleep(5)
        A.fill('input[placeholder="e.g. Gasser"]', 'Nour'); A.get_by_role('button', name='Female', exact=True).click()
        for _ in range(12):
            if A.locator('[data-onb-together]').count(): break
            A.get_by_role('button', name='Continue').click(); time.sleep(1.2)
        ok = A.locator('[data-onb-together]').count() == 1; check(ok, 'onboarding ends with “Train together” (group / partner / family)')
        if ok:
            A.fill('[data-join-input]', state.get('glink', 'x')); time.sleep(4); shot(A, 'onboard-together')
        sid = A.evaluate("localStorage.getItem('fc.sid')")
        if sid:
            with open('/tmp/r5-fresh-sids', 'a') as f: f.write(sid + '\n')
        ca.close()

    for n, f in [('famjoin', t_famjoin), ('dominance', t_dominance), ('group', t_group), ('wheel', t_wheel), ('admin', t_admin), ('more', t_more), ('onboard', t_onboard)]: step(n, f)
    b.close()
print(f"\n{sum(1 for r in res if r[0])}/{len(res)} passed"); [print('FAIL', w) for ok, w in res if not ok]
print('page errors:', errs[:5])
