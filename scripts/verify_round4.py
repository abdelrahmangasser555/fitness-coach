# Round-4 checks on the live app with throwaway IDs only (Omar + Mariam test couple; never the real account).
# Usage: python3 scripts/verify_round4.py [steps...]  steps: nav notif drawer talk name settings
import time, sys, json, subprocess, traceback, os
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
SID = {w: open(f'/tmp/{w}-sid').read().strip() for w in ('mariam', 'omar')}
CODE = {w: open(f'/tmp/{w}-code').read().strip() for w in ('mariam', 'omar')}
assert all(open(os.path.expanduser('~/.fitness-coach/config.json')).read().find(s) < 0 for s in SID.values()), 'never the real account'
steps = sys.argv[1:] or ['nav', 'notif', 'drawer', 'talk', 'name', 'settings']
errs = []; res = []
def shot(pg, n): pg.screenshot(path=f'{OUT}/r4-{n}.png'); print('shot', n)
def check(c, w): res.append((bool(c), w)); print(('OK  ' if c else 'FAIL') + ' ' + w)
def close_modal(pg):
    for t in ('Keep it going', 'Not now', 'Maybe later', 'Got it'):
        if pg.locator(f'text={t}').count(): pg.get_by_text(t).first.click(); time.sleep(0.6)
def coach(sid, *a): return json.loads(subprocess.check_output(['node', 'scripts/coach.mjs', '--sid', sid, *a], cwd='/workspace/fitness-coach'))
INIT = """localStorage.setItem('fc.nohello','1');
Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: function (p) { (window.__vib ||= []).push(p); return true } });"""
def ctx(b):
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA)
    c.add_init_script(INIT); pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg
def login(pg, who):
    pg.goto(URL + '#/join/' + SID[who]); time.sleep(9); close_modal(pg)
    if pg.locator('[data-action=finish]').count(): pg.click('[data-action=finish]'); time.sleep(1); pg.click('[data-finish-confirm]'); time.sleep(3)
def wait(pg, sel, s=45):
    t = time.time()
    while time.time() - t < s:
        if pg.locator(sel).count(): return True
        time.sleep(1)
    return False
def nav(pg, path): pg.goto(URL + '#/more'); time.sleep(0.6); pg.goto(URL + '#/' + path); time.sleep(2.5)
def step(name, fn):
    if name not in steps: return
    try: fn()
    except Exception as e: check(False, f'{name} crashed: {str(e)[:300]}'); traceback.print_exc()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    ca, A = ctx(b); login(A, 'omar')
    cb, B = ctx(b); login(B, 'mariam')
    def t_nav():
        nav(A, 'today'); close_modal(A)
        fab = A.locator('[data-coach-fab]'); navb = A.locator('[data-nav]')
        check(fab.count() == 1, f"coach button beside the nav (mood: {fab.get_attribute('data-coach-fab') if fab.count() else '?'})")
        if fab.count():
            fb, nb = fab.bounding_box(), navb.bounding_box()
            check(nb['x'] + nb['width'] <= fb['x'] and fb['width'] > 50, f"nav shifted left (nav ends {nb['x'] + nb['width']:.0f}px, coach starts {fb['x']:.0f}px)")
            check(fab.inner_text().strip() == '', 'coach button has no words')
        shot(A, '01-nav'); fab.click(); time.sleep(2); check('#/talk' in A.url, 'coach button opens the chat')
        nav(A, 'coach'); time.sleep(1); check(A.evaluate('location.hash') == '#/talk' and A.locator('[data-coach-eta]').count() == 1, 'old #/coach link redirects to the chat')
    def t_notif():
        A.evaluate("localStorage.setItem('x','1')"); nav(A, 'notifications')
        if A.locator('[data-mark-all]').is_enabled(): A.click('[data-mark-all]'); time.sleep(2)
        # Mariam sends a kiss and a message; the coach replies and reacts
        nav(B, 'dm?c=' + CODE['omar']); B.fill('[data-composer]', 'Omar! 3amalt eh fel gym? 💪'); B.click('[data-send]'); time.sleep(2)
        B.click('[data-chat-menu]'); time.sleep(0.8); B.locator('[data-menu-item]', has_text='kiss').first.click(); time.sleep(2)
        nav(A, 'talk'); A.fill('[data-composer]', 'ya coach mesh ray7 el gym enaharda'); A.click('[data-send]'); time.sleep(5)
        nav(A, 'today')
        coach(SID['omar'], 'chat-reply', 'Mashi ya Omar, bas 20 de2i2a walk el leila 🙏', '--mood', 'fedup', '--react', 'dislike', '--quiet')
        t0 = time.time(); n = '0'
        while time.time() - t0 < 60:
            if A.locator('[data-notif-badge]').count(): n = A.locator('[data-notif-badge]').first.get_attribute('data-notif-badge')
            if int(n) >= 3: break
            time.sleep(1)
        ok = int(n) > 0
        check(ok and int(n) >= 3, f'unread count on my avatar: {n}'); time.sleep(1); shot(A, '02-avatar-badge')
        A.click('[data-me-avatar]'); time.sleep(2); check('#/settings' in A.url, 'tapping my avatar opens Settings (not the coach)')
        nav(A, 'today'); A.locator('[data-notif-badge]').first.click(); time.sleep(2.5); check('#/notifications' in A.url, 'tapping the number opens Notifications')
        kinds = A.evaluate("[...document.querySelectorAll('[data-notif-item][data-unread]')].map(e => e.getAttribute('data-notif-item'))"); print('   unread kinds', kinds)
        check({'kiss', 'message', 'coach', 'reaction'} <= set(kinds), 'feed has the kiss, the message, the coach reply and the reaction')
        shot(A, '03-notifications')
        A.click('[data-mark-all]'); time.sleep(2); check(A.locator('[data-notif-item][data-unread]').count() == 0, 'mark all read')
        nav(A, 'today'); check(A.locator('[data-notif-badge]').count() == 0, 'badge clears after mark all read')
    def t_drawer():
        nav(A, 'today'); close_modal(A); wait(A, '[data-open-person]', 30); A.locator('[data-open-person]').first.click(); time.sleep(2.5)
        check(A.locator('[data-person-sheet]').count() == 1, 'drawer opens')
        g = A.evaluate("[...document.querySelectorAll('[data-person-sheet], [data-person-sheet] *')].filter(e => /gradient/.test(getComputedStyle(e).backgroundImage)).length")
        check(g == 0, f'no gradients inside the drawer ({g})')
        check(A.locator('[data-person-calendar] [data-cal]').count() == 35, 'calendar: 35 day cells (5 weeks)')
        check(A.locator('[data-person-streaks]').count() == 1 and A.locator('[data-recent-msg]').count() >= 1, f"streaks + recent messages ({A.locator('[data-recent-msg]').count()})")
        shot(A, '04-drawer')
        A.locator('[data-person-recent]').scroll_into_view_if_needed(); time.sleep(0.8); shot(A, '05-drawer-bottom')
        A.evaluate('window.__vib = []; window.__fcFx.length = 0'); A.click('[data-person-kiss]'); time.sleep(2.5)
        vib = A.evaluate('window.__vib'); fx = A.evaluate('window.__fcFx.map(x => [x.fx, x.vib, x.snd])'); print('   vibrate', vib, 'fx', fx)
        check(any(isinstance(v, list) and len(v) == 5 for v in vib), 'kiss: vibration pattern'); check(any(f[0] == 'kiss' and f[2] for f in fx), 'kiss: sound played')
    def t_talk():
        nav(A, 'talk'); ok = wait(A, '[data-reaction=dislike]', 20); check(ok, 'coach 👎 shows on my message'); shot(A, '06-reaction')
        coach(SID['omar'], 'note', 'Plan for tomorrow', 'Leg day 18:00 insha2allah, w 150g protein.', '--kind', 'plan', '--quiet')
        coach(SID['omar'], 'note', 'Nice streak', 'Keep it up, 3 days in a row 🔥', '--kind', 'win', '--quiet')
        ok = wait(A, 'text=Nice streak', 40); check(ok and A.locator('[data-note-label]').count() >= 2, 'several notes arrive inside the chat')
        time.sleep(1); shot(A, '07-notes-in-chat')
        A.click('[data-chat-menu]'); time.sleep(0.8); A.locator('[data-menu-item]', has_text='Notes').first.click(); time.sleep(1.5)
        check(A.locator('[data-notes-day]').count() >= 1 and A.locator('[data-note-item]').count() >= 2, f"Notes sheet grouped by day ({A.locator('[data-notes-day]').count()} days)"); shot(A, '08-notes-sheet')
        A.keyboard.press('Escape'); time.sleep(0.5)
        r = coach(SID['omar'], 'chat'); check(any(m.get('reaction') == 'dislike' for m in r['recent']), 'CLI `chat` shows the reaction')
    def t_name():
        nav(A, 'talk'); A.click('[data-chat-pill]'); time.sleep(1.2)
        check(A.locator('[data-coach-name-sheet]').count() == 1, 'tapping the coach opens the name drawer')
        A.locator('[data-coach-name-input]').fill(''); A.locator('[data-coach-name-input]').focus(); A.keyboard.type('Kemo', delay=120); time.sleep(0.8)
        v = A.locator('[data-name-value]').inner_text().replace('\n', ''); check(v == 'Kemo', f'name drawn big at the top: {v!r}')
        check(A.locator('[data-coach-name-input]').evaluate('e => getComputedStyle(e).opacity') == '0', 'the input box itself is hidden (money-app style)')
        shot(A, '09-coach-name'); A.click('[data-coach-name-save]'); time.sleep(3)
        check(coach(SID['omar'], 'get', 'profile').get('coachName') == 'Kemo', 'coach name saved')
    def t_settings():
        nav(A, 'settings'); A.locator('[data-feedback-settings]').scroll_into_view_if_needed(); time.sleep(0.8); shot(A, '10-settings-sounds')
        A.locator('[data-pref=sound] [role=switch]').click(); time.sleep(0.5); check(A.evaluate("localStorage.getItem('fc.sound')") == '0', 'sound toggle off')
        A.locator('[data-pref=haptics] [role=switch]').click(); time.sleep(0.5); check(A.evaluate("localStorage.getItem('fc.haptics')") == '0', 'haptics toggle off')
        nav(A, 'dm?c=' + CODE['mariam']); A.evaluate('window.__vib = []; window.__fcFx.length = 0'); A.fill('[data-composer]', 'silent test'); A.click('[data-send]'); time.sleep(2)
        fx = A.evaluate('window.__fcFx.map(x => [x.fx, x.vib, x.snd])'); vib = A.evaluate('window.__vib'); print('   off:', fx, vib)
        check(any(f[0] == 'send' for f in fx) and not any(f[1] or f[2] for f in fx) and not vib, 'with both off: no sound, no vibration')
        nav(A, 'settings'); A.locator('[data-pref=sound] [role=switch]').click(); A.locator('[data-pref=haptics] [role=switch]').click(); time.sleep(0.5)
        check(A.evaluate("localStorage.getItem('fc.sound') + localStorage.getItem('fc.haptics')") == '11', 'both back on')
    for n, f in [('nav', t_nav), ('notif', t_notif), ('drawer', t_drawer), ('talk', t_talk), ('name', t_name), ('settings', t_settings)]: step(n, f)
    print('\nSUMMARY', sum(1 for r in res if r[0]), '/', len(res)); [print('FAIL', w) for ok, w in res if not ok]
    print('errors', errs[:10])
