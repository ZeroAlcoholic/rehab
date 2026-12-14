"""Today's target, one-tap set completion, rep range, continue-today and personal best (synthetic data)."""
from pathlib import Path
import functools, http.server, threading, json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
# The page loads dozens of modules at once; the default backlog of 5 refuses some.
http.server.ThreadingHTTPServer.request_queue_size = 128
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
READ = "async()=>{const {openRepository}=await import('./src/storage/repository.js');const {createService}=await import('./src/app/service.js');return createService(await openRepository()).read();}"
SEED = """async()=>{
  const {openRepository}=await import('./src/storage/repository.js');
  const {createService}=await import('./src/app/service.js');
  const s=createService(await openRepository());
  const t=(date,exerciseId,machine,load,reps,extra={})=>s.save('training',{date,exerciseId,machine,unit:'kg',
    sets:reps.map(r=>({load,reps:r})),pain:'none',technique:'stable',note:'',...extra});
  await t('2026-11-01','chest_press','進步胸推',30,[10,9]);
  await t('2026-11-08','chest_press','進步胸推',30,[12,12]);
  await t('2026-11-08','lat_pulldown','次數下拉',40,[10,9]);
  await t('2026-11-08','leg_press','未標腿推',80,[12,12],{pain:'unknown'});
  await t('2026-11-08','seated_row','疼痛划船',30,[12,12],{pain:'significant'});
  await t('2026-11-08','leg_curl','暖身腿彎',20,[12,12],{analysisExcludedReason:'暖身'});
}"""
results = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True)
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.locator('#record:enabled').wait_for()
        page.evaluate(SEED)
        page.reload()
        page.locator('#record:enabled').wait_for()
        card = lambda text: page.locator('.equipment-shortcut').filter(has_text=text)

        # Cards: load step at the top of the range; reported pain blocks it, an unrecorded feeling does not.
        assert '加重：30 → 32.5 kg' in card('進步胸推').locator('.equipment-target').inner_text()
        assert '每組多 1 次' in card('次數下拉').locator('.equipment-target').inner_text()
        assert '加重：80 → 82.5 kg' in card('未標腿推').locator('.equipment-target').inner_text()
        assert '先降重或暫停' in card('疼痛划船').locator('.equipment-target').inner_text()
        assert card('暖身腿彎').count() == 0
        results.append('cards show double-progression target; reported pain blocks load increases, unrecorded feeling does not')

        # Pain: no numeric targets in the form.
        card('疼痛划船').click()
        assert page.locator('.target-card').get_attribute('data-kind') == 'rest'
        assert page.locator('.set-target').count() == 0
        page.get_by_role('button', name='關閉', exact=True).click()
        page.locator('dialog[open]').wait_for(state='detached')

        # Changing only the rep range is not unsaved input: closing does not ask.
        card('進步胸推').click()
        page.get_by_role('combobox', name='目標次數範圍', exact=True).select_option('12-15')
        assert page.get_by_label('第 1 組重量', exact=True).input_value() == '30'
        asked = []
        record_prompt = lambda d: asked.append(d.message)
        page.on('dialog', record_prompt)
        page.locator('dialog[open]').get_by_role('button', name='關閉', exact=True).click()
        page.locator('dialog[open]').wait_for(state='detached')
        page.remove_listener('dialog', record_prompt)
        assert not asked, asked
        page.evaluate("localStorage.removeItem('rehab-training-prefs-v1')")

        # Load step is already in the blank sets; one tap completes a set and starts the rest countdown.
        card('進步胸推').click()
        target = page.locator('.target-card')
        assert target.get_attribute('data-kind') == 'load'
        assert '32.5 kg × 8 · 8' in target.inner_text()
        assert page.get_by_label('第 1 組重量', exact=True).input_value() == '32.5'
        assert page.get_by_label('第 2 組重量', exact=True).input_value() == '32.5'
        assert page.locator('.set-reference').first.inner_text() == '前次 30 kg × 12'
        assert page.get_by_label('第 1 組次數', exact=True).get_attribute('placeholder') == '8'
        assert page.get_by_label('第 1 組次數', exact=True).input_value() == ''
        page.get_by_role('button', name='第 1 組完成目標 8 次', exact=True).click()
        assert page.get_by_label('第 1 組次數', exact=True).input_value() == '8'
        assert page.locator('.training-save .rest-badge').is_visible()
        assert '休息 01:' in page.locator('.training-save .rest-badge').inner_text()
        assert page.get_by_text('已填 1 / 2 組', exact=True).is_visible()
        results.append('blank sets start at the target load; one tap fills a set and starts a visible rest countdown')

        # Rep range is the user's choice and is remembered per equipment.
        page.get_by_role('combobox', name='目標次數範圍', exact=True).select_option('12-15')
        assert target.get_attribute('data-kind') == 'reps'
        assert '30 kg × 13 · 13' in target.inner_text()
        assert page.get_by_role('combobox', name='目標次數範圍', exact=True).evaluate('n=>n===document.activeElement')
        # Blank sets follow the target; the finished set keeps its load.
        assert page.get_by_label('第 1 組重量', exact=True).input_value() == '32.5'
        assert page.get_by_label('第 2 組重量', exact=True).input_value() == '30'
        page.get_by_role('combobox', name='目標次數範圍', exact=True).select_option('8-12')
        assert page.get_by_label('第 2 組重量', exact=True).input_value() == '32.5'
        # A load the user typed stays when the range changes again.
        page.get_by_label('第 2 組重量', exact=True).fill('35')
        page.get_by_role('combobox', name='目標次數範圍', exact=True).select_option('12-15')
        assert page.get_by_label('第 2 組重量', exact=True).input_value() == '35'
        page.get_by_role('combobox', name='目標次數範圍', exact=True).select_option('8-12')
        page.get_by_label('第 2 組重量', exact=True).fill('32.5')
        page.get_by_label('第 2 組次數', exact=True).fill('9')
        page.get_by_role('button', name='儲存紀錄', exact=True).click()
        page.locator('dialog[open]').wait_for(state='hidden')
        assert '新個人紀錄：胸推 32.5 kg × 9 次' in page.locator('#notice').inner_text()
        results.append('rep range changes the target; a heavier top set announces a personal best')

        # Continue today: same record, previous session beside each row, no repeated best.
        today_card = page.locator('.equipment-shortcut.done-today').filter(has_text='進步胸推')
        assert '今天已記 2 組' in today_card.inner_text()
        today_card.click()
        assert page.locator('dialog[open] h2').inner_text() == '追加一組'
        assert page.get_by_label('第 3 組次數', exact=True).evaluate('n=>n===document.activeElement')
        assert page.locator('.set-reference').count() == 2
        assert page.locator('.set-target').count() == 0, 'Finished sets and rows without a previous set get no target'
        page.get_by_role('button', name='關閉', exact=True).click()
        page.locator('dialog[open]').wait_for(state='detached')
        today_card.click()
        page.get_by_label('第 3 組次數', exact=True).fill('8')
        page.get_by_role('button', name='儲存紀錄', exact=True).click()
        page.locator('dialog[open]').wait_for(state='hidden')
        assert '新個人紀錄' not in page.locator('#notice').inner_text()
        state = page.evaluate(READ)
        presses = [r for r in state['records'] if r['data']['machine'] == '進步胸推' and r['data']['date'] != '2026-11-01' and r['data']['date'] != '2026-11-08']
        assert len(presses) == 1 and [s['reps'] for s in presses[0]['data']['sets']] == [8, 9, 8]
        results.append('today card continues one record, closes without a prompt when untouched, does not repeat the best')

        # A lower set is not a best; reloading keeps the chosen range.
        prefs = json.loads(page.evaluate("localStorage.getItem('rehab-training-prefs-v1')"))
        assert set(prefs['ranges'].values()) == {'8-12'}
        page.evaluate("localStorage.setItem('rehab-training-prefs-v1','{broken')")
        page.reload()
        page.locator('#record:enabled').wait_for()
        assert page.evaluate("localStorage.getItem('rehab-training-prefs-v1')") is None
        card('次數下拉').click()
        page.get_by_role('button', name='第 1 組完成目標 11 次', exact=True).click()
        page.get_by_role('button', name='第 2 組完成目標 10 次', exact=True).click()
        page.get_by_role('button', name='儲存紀錄', exact=True).click()
        page.locator('dialog[open]').wait_for(state='hidden')
        assert '新個人紀錄：滑輪下拉 40 kg × 11 次' in page.locator('#notice').inner_text()
        results.append('corrupt preferences are dropped; reps-only best is announced')

        # Progress shows raw best and period change.
        page.locator('#range').select_option('0')
        trend = page.locator('[data-exercise-id="chest_press"] .performance-trend')
        assert trend.inner_text() == '最佳 32.5 kg × 9 · 期間 +2.5 kg', trend.inner_text()
        results.append('progress lists raw best set and period change')

        # What it trains and what doing it wrong looks like, without extra taps.
        page.locator('#record').click()
        assert page.locator('dialog[open] select optgroup').count() >= 5
        page.get_by_role('combobox', name='動作', exact=True).select_option('hip_hinge')
        assert '主練 臀肌群、腿後肌群' in page.locator('.exercise-muscles').inner_text()
        assert '感覺在大腿後側與臀部' in page.locator('.exercise-muscles').inner_text()
        guide = page.locator('dialog[open] .exercise-guide')
        assert guide.evaluate('n=>n.open'), 'A new exercise opens the cues'
        assert '這樣算練錯' in guide.inner_text() and '彎腰駝背' in guide.inner_text()
        assert 'null' not in page.locator('dialog[open]').inner_text()
        page.once('dialog', lambda d: d.accept())
        page.get_by_role('button', name='關閉', exact=True).click()
        page.locator('dialog[open]').wait_for(state='detached')
        card('未標腿推').click()
        assert not guide.evaluate('n=>n.open'), 'A known machine keeps the set rows in view'
        assert guide.locator('summary').inner_text().startswith('要點')
        page.get_by_role('button', name='有代償', exact=True).click()
        assert guide.evaluate('n=>n.open'), 'Marking compensation shows the mistakes'
        page.once('dialog', lambda d: d.accept())
        page.get_by_role('button', name='關閉', exact=True).click()
        page.locator('dialog[open]').wait_for(state='detached')
        results.append('muscles and feel visible; cues open while learning; compensation reveals mistakes; grouped picker')

        # Layout: the first set fits on screen; no horizontal overflow at 320px and large text.
        page.set_viewport_size({'width': 360, 'height': 800})
        card('未標腿推').click()
        row = page.locator('.set-row').first.bounding_box()
        assert row['y'] + row['height'] < 800 - 120, row
        for width in [320, 412]:
            page.set_viewport_size({'width': width, 'height': 915})
            page.evaluate("document.documentElement.style.fontSize='200%'")
            overflow = page.evaluate("[...document.querySelectorAll('dialog[open] .set-row')].every(n=>n.scrollWidth<=n.clientWidth+1)")
            assert overflow, width
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
        page.evaluate("document.documentElement.style.fontSize='100%'")
        results.append('first set above the save bar at 360x800; set rows fit at 320/412px with 200% text')
        assert not errors, errors
        browser.close()
finally:
    server.shutdown()
print(json.dumps(results, ensure_ascii=False, indent=2))
print('PASS: progression targets, one-tap sets, rep range, continue today, personal best, layout')
