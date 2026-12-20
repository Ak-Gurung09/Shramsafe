"""Accessibility audit with axe-core (WCAG 2.0/2.1 A+AA + best practice) in headless Chromium.

Usage: AXE=path/to/axe.min.js [PW=chromium] python scripts/audit_a11y.py http://localhost:8765/
Get axe.min.js from the axe-core npm package (MPL-2.0), e.g. npm pack axe-core.
"""
import os, sys, json
from playwright.sync_api import sync_playwright
U = sys.argv[1]
AXE = open(os.environ['AXE']).read()
def axe(pg, label):
    pg.add_script_tag(content=AXE)
    r = pg.evaluate("axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']}).then(r => r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, t: v.nodes.slice(0,3).map(n => n.target.join(' '))})))")
    print(f'== {label}: {len(r)} violations')
    for v in r: print('  ', v['impact'], v['id'], v['n'], '-', v['help'], v['t'])
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ['PW']) if os.environ.get('PW') else p.chromium.launch()
    for theme in ('light', 'dark'):
        for lang in ('en', 'ne'):
            ctx = b.new_context(viewport={'width': 360, 'height': 800}, service_workers='block')
            ctx.add_init_script(f"localStorage.setItem('shramsafe.theme','{theme}');localStorage.setItem('shramsafe.lang','{lang}');")
            pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
            pg.goto(U, wait_until='networkidle'); pg.wait_for_timeout(800)
            axe(pg, f'first screen {lang} {theme}')
            if lang == 'en' and theme == 'light':
                pg.click('#mapBtn'); pg.wait_for_selector('.leaflet-tile-loaded', timeout=20000); pg.wait_for_timeout(800)
                axe(pg, 'map panel'); pg.click('#mapClose')
                # focus after choosing town + work
                pg.click('.city-btn >> nth=2'); pg.click('.work-card >> nth=2'); pg.wait_for_timeout(1500)
                print('focus after choosing work:', pg.evaluate("document.activeElement.tagName + '#' + document.activeElement.id + '.' + document.activeElement.className"))
            pg.goto(U + f'?city=nepalgunj&work=heavy&lang={lang}', wait_until='networkidle'); pg.wait_for_timeout(1500)
            axe(pg, f'answer {lang} {theme}')
            pg.click('#replayBtn'); pg.wait_for_timeout(1000); pg.check('#nwToggle'); pg.click('#how summary'); pg.wait_for_timeout(400)
            axe(pg, f'replay+how {lang} {theme}')
            print('errors', errs)
            ctx.close()
    b.close()
