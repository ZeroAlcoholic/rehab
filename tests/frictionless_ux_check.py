"""Frictionless mobile UX checks: steppers, bulk load, feeling chips, draft recovery, region chips, append set, rest timer, 0-10 score scale and 24h rehab context."""
from pathlib import Path
import functools, http.server, threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

# The page loads dozens of modules at once; the default backlog of 5 refuses some.

http.server.ThreadingHTTPServer.request_queue_size = 128

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True)
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.locator('#record').wait_for(state='visible')
        page.evaluate("""async () => {
          const {openRepository}=await import('./src/storage/repository.js');
          const {createService}=await import('./src/app/service.js');
          const {localDate}=await import('./src/ui/dom.js');
          const today=localDate();
          const s=createService(await openRepository());
          await s.save('training', {
            date:'2026-01-10',exerciseId:'chest_press',machine:'胸推 01',unit:'kg',
            posture:'座椅 4 · 中握',
            sets:[{load:40,reps:12},{load:40,reps:12}],
            pain:'none',technique:'stable',note:''
          });
          await s.save('training', {
            date:'2026-01-11',exerciseId:'leg_extension',machine:'腿伸展 02',unit:'kg',
            sets:[{load:35,reps:12}],pain:'none',technique:'stable',note:''
          });
          await s.save('inbody', {
            date:'2026-01-11',
            measurementContext:{device:'A 館 InBody 270',conditions:'空腹晨量'},
            metrics:{weight:68,skeletal_muscle_mass:31,body_fat_mass:13,body_fat_percentage:19},
            note:''
          });
        }""")
        page.reload()

        # 1. Quick region chips + posture badge on shortcut card
        assert '座椅 4 · 中握' in page.locator('.equipment-shortcut').filter(has_text='胸推 01').inner_text()
        page.locator('.region-quick-chip', has_text='股四頭肌').click()
        assert page.locator('.equipment-shortcut:visible').count() == 1
        assert '腿伸展 02' in page.locator('.equipment-shortcut:visible').inner_text()
        page.locator('.region-quick-chip', has_text='全部').click()
        assert page.locator('.equipment-shortcut:visible').count() == 2

        # 2. Training dialog: bulk load +2.5, fill previous, per-set stepper +1, quick feeling chip, rest timer, draft recovery
        page.locator('.equipment-shortcut').filter(has_text='胸推 01').click()
        # Every set reached 12 last time, so blank sets already carry the next load.
        assert page.get_by_label('第 1 組重量', exact=True).input_value() == '42.5'
        page.get_by_role('button', name='全部組數重量增加 2.5 kg', exact=True).click()
        assert page.get_by_label('第 1 組重量', exact=True).input_value() == '45'
        assert page.get_by_label('第 2 組重量', exact=True).input_value() == '45'
        page.get_by_role('button', name='空白次數同前次', exact=True).click()
        page.get_by_role('button', name='第 2 組加 1 次', exact=True).click()
        assert page.get_by_label('第 2 組次數', exact=True).input_value() == '13'
        page.get_by_role('button', name='無痛且穩定', exact=True).click()
        assert page.get_by_role('button', name='無痛且穩定', exact=True).get_attribute('aria-pressed') == 'true'

        # Rest timer start and stop
        page.get_by_role('button', name='開始 60 秒休息計時', exact=True).click()
        assert '休息 0' in page.locator('.rest-readout').inner_text()
        page.get_by_role('button', name='停止休息計時', exact=True).click()
        assert page.locator('.rest-readout').inner_text() == '休息計時'

        # Wait for debounced draft write, then reload and recover
        page.wait_for_timeout(300)
        page.reload()
        page.locator('#record:enabled').wait_for()
        assert page.locator('#draft-banner').is_visible()
        page.locator('#draft-banner').get_by_role('button', name='繼續編輯', exact=True).click()
        assert page.get_by_label('第 1 組重量', exact=True).input_value() == '45'
        assert page.get_by_label('第 2 組次數', exact=True).input_value() == '13'
        assert page.get_by_role('button', name='無痛且穩定', exact=True).get_attribute('aria-pressed') == 'true'
        page.get_by_role('button', name='儲存紀錄', exact=True).click()
        page.locator('dialog[open]').wait_for(state='hidden')
        assert page.locator('#draft-banner').is_hidden()

        # 3. Daily "+追加一組"
        day_card = page.locator('#training-day .day-record').filter(has_text='胸推 01')
        day_card.get_by_role('button', name='＋追加一組', exact=True).click()
        assert page.get_by_label('第 3 組重量', exact=True).input_value() == '45'
        assert page.get_by_label('第 3 組次數', exact=True).input_value() == ''
        page.get_by_role('button', name='第 3 組加 1 次', exact=True).click()
        page.get_by_label('第 3 組次數', exact=True).fill('11')
        page.get_by_role('button', name='儲存紀錄', exact=True).click()
        page.locator('dialog[open]').wait_for(state='hidden')
        assert '3 組' in page.locator('#training-day .day-totals').inner_text()

        # 4. InBody reuse last device & conditions
        page.locator('#inbody').click()
        page.get_by_role('button', name='帶入上次機型與條件', exact=True).click()
        assert page.get_by_label('量測機型／地點（選填）').input_value() == 'A 館 InBody 270'
        page.get_by_role('button', name='關閉', exact=True).click()

        # 5. Rehab 0-10 score scale + 24h recent training context
        page.locator('#rehab-panel .rehab-options > summary').click()
        page.get_by_role('button', name='記錄不適', exact=True).click()
        page.get_by_role('button', name='疼痛分數 4 分', exact=True).click()
        assert page.get_by_label('疼痛分數（0–10，選填）').input_value() == '4'
        page.get_by_role('button', name='儲存狀況', exact=True).click()
        page.locator('dialog[open]').wait_for(state='hidden')
        page.locator('#rehab-panel .rehab-trend > summary').click()
        recent_box = page.locator('.rehab-recent-training')
        assert recent_box.is_visible()
        assert '胸推 01' in recent_box.inner_text()
        assert '不推論因果' in recent_box.inner_text()

        # 6. Narrow viewport + 200% zoom overflow checks
        for width in [320, 412]:
            page.set_viewport_size({'width': width, 'height': 915})
            page.evaluate("document.documentElement.style.fontSize='200%'")
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'page overflow at {width}'
        page.evaluate("document.documentElement.style.fontSize='100%'")

        assert not errors, errors
        browser.close()
        print('PASS: frictionless steppers, bulk load, feeling chips, rest timer, draft recovery, region chips, append set, InBody reuse, 0-10 score scale, 24h rehab context, 320/412px 200% zoom')
finally:
    server.shutdown()
