# Round-3 checks on the live app with throwaway IDs only (Omar + Mariam linked as a test couple; never the real account).
# Usage: python3 scripts/verify_round3.py [steps...]  steps: home drawer kiss chat keyboard menu memories ring coach today onboard
import time, sys, json, subprocess, traceback, os
from playwright.sync_api import sync_playwright
URL = 'https://blissful-sonnet-qjq8.here.now/'
OUT = '/workspace/fitness-coach/screenshots'
UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
SID = {w: open(f'/tmp/{w}-sid').read().strip() for w in ('mariam', 'omar')}
CODE = {w: open(f'/tmp/{w}-code').read().strip() for w in ('mariam', 'omar')}
assert all(open(os.path.expanduser('~/.fitness-coach/config.json')).read().find(s) < 0 for s in SID.values()), 'never the real account'
steps = sys.argv[1:] or ['home', 'drawer', 'kiss', 'chat', 'keyboard', 'menu', 'memories', 'ring', 'coach', 'today', 'onboard']
errs = []; res = []
def shot(pg, n): pg.screenshot(path=f'{OUT}/r3-{n}.png'); print('shot', n)
def check(c, w): res.append((bool(c), w)); print(('OK  ' if c else 'FAIL') + ' ' + w)
def close_modal(pg):
    for t in ('Keep it going', 'Not now', 'Maybe later', 'Got it'):
        if pg.locator(f'text={t}').count(): pg.get_by_text(t).first.click(); time.sleep(0.6)
def coach(sid, *a): return json.loads(subprocess.check_output(['node', 'scripts/coach.mjs', '--sid', sid, *a], cwd='/workspace/fitness-coach'))
def ctx(b):
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Africa/Cairo', user_agent=UA, permissions=['microphone', 'camera'])
    c.add_init_script("localStorage.setItem('fc.nohello','1')")  # tests never register with the coach
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg
def login(pg, who):
    pg.goto(URL + '#/join/' + SID[who]); time.sleep(9); close_modal(pg)
    if pg.locator('[data-action=finish]').count(): pg.click('[data-action=finish]'); time.sleep(1); pg.click('[data-finish-confirm]'); time.sleep(3)
def wait(pg, sel, s=45):
    t = time.time()
    while time.time() - t < s:
        if pg.locator(sel).count(): return True
        time.sleep(1)
    return False
def step(name, fn):
    if name not in steps: return
    try: fn()
    except Exception as e: check(False, f'{name} crashed: {e}'); traceback.print_exc()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
    ca, A = ctx(b); login(A, 'omar')
    cb, B = ctx(b); login(B, 'mariam')
    dmA = URL + '#/dm?c=' + CODE['mariam']; dmB = URL + '#/dm?c=' + CODE['omar']
    def home():
        A.goto(URL + '#/today'); time.sleep(4); close_modal(A)
        check(A.locator('[data-action=talk-coach]').count() == 1, 'Home: Talk to coach quick action')
        check(A.locator('[data-today-card-title]').count() == 1, f"Home: Today's workout card shows {A.locator('[data-today-card-title]').first.inner_text() if A.locator('[data-today-card-title]').count() else '?'}")
        shot(A, '01-home'); A.locator('[data-action=talk-coach]').scroll_into_view_if_needed(); time.sleep(0.5); shot(A, '01b-home-coach-tile')
    def drawer():
        A.goto(URL + '#/today'); time.sleep(6); close_modal(A)
        ok = wait(A, '[data-open-person]', 40); check(ok, 'Together: partner avatar is tappable')
        A.locator('[data-open-person]').first.click(); time.sleep(2)
        check(A.locator('[data-person-sheet]').count() == 1, 'person drawer opens'); check(A.locator('[data-person-kiss]').count() == 1, 'drawer: kiss (partner)')
        check(A.locator('[data-person-nudge]').count() == 1 and A.locator('[data-person-chat]').count() == 1, 'drawer: chat + nudge')
        hd = A.evaluate("[...document.querySelectorAll('[data-person-sheet] img')].map(i => [i.naturalWidth, i.src.slice(0, 5)])"); print('   drawer imgs', hd)
        shot(A, '02-drawer')
    def kiss():
        B.goto(URL + '#/today'); time.sleep(3)
        if not A.locator('[data-person-sheet]').count(): A.goto(URL + '#/today'); time.sleep(5); A.locator('[data-open-person]').first.click(); time.sleep(1.5)
        A.click('[data-person-kiss]'); time.sleep(1.2); shot(A, '03-kiss-sent'); t0 = time.time()
        ok = wait(B, '[data-kiss-overlay]', 60); check(ok, f'Mariam sees the kiss in-app ({time.time() - t0:.0f}s)'); time.sleep(0.6); shot(B, '04-kiss-received'); time.sleep(4)
        A.click('[data-person-nudge]'); t0 = time.time(); time.sleep(1)
        ok = wait(B, 'text=nudged', 60); check(ok, f'Mariam gets the nudge toast ({time.time() - t0:.0f}s)'); shot(B, '05-nudge-received')
    def chat():
        A.goto(dmA); time.sleep(4)
        check(A.locator('nav').count() == 0 or not A.locator('nav').first.is_visible(), 'chat page hides the bottom nav')
        check(A.locator('[data-chat-back]').count() == 1 and A.locator('[data-chat-pill]').count() == 1 and A.locator('[data-chat-menu]').count() == 1, 'header: back + avatar/name pill + menu')
        A.fill('[data-composer]', 'Ezayek ya Mariam? Yalla gym el naharda 💪'); A.click('[data-send]'); time.sleep(2)
        A.locator('[data-file-input]').set_input_files('/workspace/fitness-coach/design-assets/bodyscan.jpg'); time.sleep(1.5)
        if A.locator('[data-send]').count(): A.click('[data-send]')
        wait(A, '[data-bubble] img', 30); time.sleep(2)
        A.locator('[data-file-input]').set_input_files('/tmp/r3clip.mp4'); time.sleep(2)
        if A.locator('[data-send]').count(): A.click('[data-send]')
        time.sleep(8)
        A.click('[data-mic]'); time.sleep(3.5); check(A.locator('[data-recording]').count() == 1, 'voice: recording bar while recording'); shot(A, '06-recording')
        A.click('[data-voice-send]'); time.sleep(6)
        kinds = A.evaluate("[...document.querySelectorAll('[data-bubble]')].map(b => b.getAttribute('data-bubble'))"); print('   bubbles A', kinds[-6:])
        shot(A, '07-chat-omar')
        B.goto(dmB); t0 = time.time(); ok = wait(B, 'text=Yalla gym', 40); check(ok, f'Mariam receives the text ({time.time() - t0:.0f}s)')
        time.sleep(6); check(B.locator('[data-bubble] img, [data-bubble] video, [data-bubble] [data-poster]').count() >= 1, 'Mariam sees the photo/video')
        check(B.locator('[data-media=voice]').count() >= 1, 'Mariam sees the voice note bubble')
        B.fill('[data-composer]', 'Aywa yalla! 7 el sob7?'); B.click('[data-send]'); time.sleep(2); shot(B, '08-chat-mariam')
        ok = wait(A, 'text=7 el sob7', 30); check(ok, 'Omar gets the reply while the chat is open (fast sync)')
        check(wait(A, 'text=Seen', 20), 'Omar sees "Seen"')
    def keyboard():
        A.goto(dmA); time.sleep(4); A.click('[data-composer]')
        y0 = A.evaluate("document.querySelector('[data-composer]').getBoundingClientRect().bottom")
        A.set_viewport_size({'width': 390, 'height': 480}); time.sleep(1.2)  # interactive-widget=resizes-content: keyboard shrinks the viewport
        y1 = A.evaluate("document.querySelector('[data-composer]').getBoundingClientRect().bottom"); vh = A.evaluate('visualViewport.height')
        check(y1 <= vh and y1 < y0, f'composer stays above the keyboard (bottom {y0:.0f} → {y1:.0f}, viewport {vh:.0f})')
        A.fill('[data-composer]', 'typing with the keyboard up…'); shot(A, '09-keyboard'); A.set_viewport_size({'width': 390, 'height': 844}); time.sleep(1)
    def menu():
        A.goto(dmA); time.sleep(3); A.click('[data-chat-menu]'); time.sleep(1)
        check(A.locator('[data-chat-panel]').count() == 1, 'menu panel opens'); shot(A, '10-chat-menu')
        A.locator('[data-menu-item]', has_text='Media').first.click(); time.sleep(3)
        check(A.locator('[data-media-grid]').count() == 1, 'Media & files grid'); shot(A, '11-media-grid'); A.keyboard.press('Escape'); time.sleep(0.5)
    def memories():
        A.goto(URL + '#/memories?s=dm:' + CODE['mariam']); time.sleep(4); A.click('[data-add-memory]'); time.sleep(1)
        A.fill('[data-mem-title]', 'First gym day together'); A.locator('[data-mem-photos]').set_input_files(['/workspace/fitness-coach/design-assets/bodyscan.jpg', '/workspace/fitness-coach/design-assets/calendar.jpg']); time.sleep(1.5)
        shot(A, '12-memory-add'); A.click('[data-mem-save]'); time.sleep(6)
        check(A.locator('[data-memory]').count() >= 1, 'memory saved in the pair space'); shot(A, '13-memories')
        B.goto(URL + '#/memories?s=dm:' + CODE['omar']); check(wait(B, 'text=First gym day together', 40), 'Mariam sees the memory'); time.sleep(3); shot(B, '13b-memories-mariam')
    def ring():
        B.goto(URL + '#/today'); time.sleep(3); close_modal(B); B.locator('[data-today-card]').first.click(); time.sleep(1.5)
        B.click('[data-today-start]'); time.sleep(4); check(B.locator('[data-action=finish]').count() == 1, 'Mariam started today’s workout'); t0 = time.time()
        A.goto(URL + '#/more'); time.sleep(1); A.goto(URL + '#/today'); time.sleep(3)
        ok = wait(A, '[data-training=on]', 75); check(ok, f'Omar sees the live training ring ({time.time() - t0:.0f}s after start)')
        time.sleep(3); tm = A.locator('[data-train-timer]').first.inner_text() if A.locator('[data-train-timer]').count() else ''
        check(bool(tm), f'timer on the avatar: {tm}'); shot(A, '14-training-ring')
        if A.locator('[data-open-person]').count(): A.locator('[data-open-person]').first.click(); time.sleep(1.5); shot(A, '15-drawer-training'); A.goto(URL + '#/more'); time.sleep(1)
        B.click('[data-action=finish]'); time.sleep(1); B.click('[data-finish-confirm]'); time.sleep(3)
    def coach_chat():
        A.goto(URL + '#/talk'); time.sleep(3)
        check(A.locator('[data-coach-eta]').count() == 1, f"Talk header: {A.locator('[data-coach-eta]').first.inner_text() if A.locator('[data-coach-eta]').count() else '?'}")
        A.fill('[data-composer]', 'ya coach ana ta3ban el naharda, a3mel eh? 3ayez a5ess 2 kilo'); A.click('[data-send]'); time.sleep(2)
        check(A.locator('[data-respond-notice]').count() == 1, f"notice: {A.locator('[data-respond-notice]').first.inner_text() if A.locator('[data-respond-notice]').count() else '?'}"); shot(A, '16-talk-sent')
        time.sleep(6); c = coach(SID['omar'], 'chat')
        check(c['lang'] == 'franco' and any('ta3ban' in (m['text'] or '') for m in c['unanswered']), f"coach CLI reads it (lang={c['lang']}, unanswered={len(c['unanswered'])})")
        A.goto(URL + '#/today'); time.sleep(3)
        coach(SID['omar'], 'chat-reply', 'Ma3lesh ya Omar 💪 el naharda 20 de2i2a walk + stretching bas, w eshrab maya kteer. Bokra Leg day insha2allah!', '--mood', 'proud', '--quiet')
        t0 = time.time(); ok = wait(A, '[data-coach-badge]', 60); check(ok, f'coach badge on my avatar ({time.time() - t0:.0f}s)'); shot(A, '17-coach-badge')
        A.goto(URL + '#/today'); time.sleep(4); check(A.locator('[data-open-person]').count() >= 1 and A.locator('[data-coach-badge]').count() >= 1, 'badge also in partner mode (couple board on Today)'); shot(A, '17b-badge-together')
        A.goto(URL + '#/talk'); time.sleep(3); check(A.locator('text=Leg day').count() >= 1, 'coach reply shows in the chat'); shot(A, '18-talk-reply')
        A.click('[data-chat-menu]'); time.sleep(1); shot(A, '19-talk-menu'); A.keyboard.press('Escape'); time.sleep(0.5)
        check(coach(SID['omar'], 'chat')['unanswered'] == [], 'chat-reply marks it answered')
    def today():
        A.goto(URL + '#/today'); time.sleep(3); close_modal(A)
        A.get_by_role('button', name='Home', exact=True).first.click(); time.sleep(1.5)
        A.locator('[data-today-card]').first.click(); time.sleep(1.5); t = A.locator('[data-today-title]').first.inner_text()
        check(A.locator('[data-today-start]').count() == 1, f'Today’s workout opens directly: {t}'); shot(A, '20-today-workout')
        A.click('[data-today-swap]'); time.sleep(1); g = A.locator('[data-swap-option]').count(); check(g > 3, f'home: {g} swap options (gym + home)'); shot(A, '21-swap-home'); A.keyboard.press('Escape'); time.sleep(0.8)
        A.get_by_role('button', name='Office', exact=True).first.click(); time.sleep(1.5); A.locator('[data-today-card]').first.click(); time.sleep(1.5); A.click('[data-today-swap]'); time.sleep(1)
        check(A.locator('[data-gym-locked]').count() >= 1, 'office: gym swaps locked'); shot(A, '22-swap-office'); A.keyboard.press('Escape'); time.sleep(0.8)
        A.get_by_role('button', name='Out', exact=True).first.click(); time.sleep(1.5); A.locator('[data-today-card]').first.click(); time.sleep(1.5)
        n = A.locator('[data-place-notice]').first.inner_text() if A.locator('[data-place-notice]').count() else ''
        check('home' in n.lower(), f'out: notice "{n}"'); check(A.locator('[data-today-start]').count() == 1, 'out: training still usable'); shot(A, '23-out'); A.keyboard.press('Escape')
        A.get_by_role('button', name='Home', exact=True).first.click(); time.sleep(1)
    def onboard():
        c3, pg3 = ctx(b); pg3.goto(URL); time.sleep(5); pg3.get_by_text('Create my profile').click(); time.sleep(4)
        if pg3.locator('input[placeholder="e.g. Gasser"]').count(): pg3.fill('input[placeholder="e.g. Gasser"]', 'R3 Tester')
        if pg3.get_by_text('Male', exact=True).count(): pg3.get_by_text('Male', exact=True).first.click(); time.sleep(0.5)
        for i in range(16):
            if pg3.locator('[data-target-weight]').count() and not pg3.locator('[data-shot-tw]').count(): shot(pg3, '24-onboard-target'); pg3.evaluate("document.body.setAttribute('data-shot-tw','1')")
            if pg3.locator('[data-onb-coach]').count(): pg3.fill('[data-coach-name]', 'Kemo'); time.sleep(1.5); shot(pg3, '25-onboard-coach'); break
            pg3.mouse.wheel(0, 2000); pg3.get_by_text('Continue').last.click(); time.sleep(0.9)
        check(pg3.locator('[data-onb-coach]').count() == 1, 'onboarding: coach name step'); c3.close()
    for n, f in [('home', home), ('drawer', drawer), ('kiss', kiss), ('chat', chat), ('keyboard', keyboard), ('menu', menu), ('memories', memories), ('ring', ring), ('coach', coach_chat), ('today', today), ('onboard', onboard)]: step(n, f)
    print('\nSUMMARY', sum(1 for r in res if r[0]), '/', len(res)); [print('FAIL', w) for ok, w in res if not ok]
    print('errors', errs[:10])
