"""Screenshot the site with headless Chromium (Playwright) into docs/screenshots/.

Usage: python -m http.server 8765 -d web &   then   python scripts/screenshots.py
Set PW_CHROMIUM to a Chromium/headless-shell binary if Playwright's own is not installed.
"""

import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "screenshots"
URL = os.environ.get("SITE", "http://localhost:8765/")


def shoot(page, name, full=True):
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path), full_page=full)
    print("saved", path.relative_to(ROOT))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    exe = os.environ.get("PW_CHROMIUM")
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        problems = []
        for width, height in ((360, 780), (1280, 860)):
            for lang in ("en", "ne"):
                for theme in ("light", "dark"):
                    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2 if width == 360 else 1)
                    ctx.add_init_script(
                        f"localStorage.setItem('shramsafe.city','nepalgunj');localStorage.setItem('shramsafe.work','heavy');"
                        f"localStorage.setItem('shramsafe.lang','{lang}');localStorage.setItem('shramsafe.theme','{theme}');"
                    )
                    page = ctx.new_page()
                    page.on("pageerror", lambda e: problems.append(str(e)))
                    page.goto(URL, wait_until="networkidle")
                    page.wait_for_selector("#headline:not(:empty)", timeout=15000)
                    page.wait_for_timeout(2500)
                    sw = page.evaluate("document.documentElement.scrollWidth")
                    if sw > width:
                        problems.append(f"horizontal scroll at {width}px ({lang},{theme}): scrollWidth={sw}")
                    shoot(page, f"w{width}_{lang}_{theme}")
                    page.click("#replayBtn")
                    page.wait_for_selector(".banner.replay", timeout=10000)
                    page.wait_for_timeout(1500)
                    page.evaluate("window.scrollTo(0,0)")
                    page.wait_for_timeout(300)
                    shoot(page, f"w{width}_{lang}_{theme}_replay")
                    if width == 1280 and lang == "en" and theme == "light":
                        page.evaluate("window.scrollTo(0,0)")
                        shoot(page, "hero_desktop_replay", full=False)
                        page.emulate_media(media="print")
                        page.set_viewport_size({"width": 794, "height": 1123})  # A4 at 96 dpi
                        shoot(page, "poster_print_preview")
                        page.pdf(path=str(OUT / "poster_example.pdf"), format="A4", print_background=True)
                        page.emulate_media(media="screen")
                        page.set_viewport_size({"width": width, "height": height})
                    if width == 360 and lang == "en" and theme == "light":
                        page.evaluate("window.scrollTo(0,0)")
                        shoot(page, "hero_mobile_top", full=False)  # README hero: first phone screen
                        page.locator("#answer").screenshot(path=str(OUT / "hero_mobile_replay.png"))
                    if width == 360 and theme == "light":
                        with page.expect_download() as dl:
                            page.click("#shareBtn")
                        dl.value.save_as(str(OUT / f"share_image_{lang}_replay.png"))
                        print("saved share image", lang)
                    ctx.close()
        # link-preview image for WhatsApp/Viber (Open Graph), a real screenshot of the replay screen
        ctx = browser.new_context(viewport={"width": 1200, "height": 630})
        ctx.add_init_script("localStorage.setItem('shramsafe.theme','light');")
        page = ctx.new_page()
        page.goto(URL + "?city=nepalgunj&work=heavy&lang=en", wait_until="networkidle")
        page.wait_for_selector("#headline:not(:empty)", timeout=15000)
        page.click("#replayBtn")
        page.wait_for_selector(".banner.replay", timeout=10000)
        page.wait_for_timeout(1500)
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=str(ROOT / "web" / "og.png"))
        print("saved web/og.png")
        ctx.close()
        # "Choose on map" panel: GPS mocked to a spot in Rupandehi so a pin is shown
        for width, height, scale in ((360, 780, 2), (1280, 860, 1)):
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=scale,
                                      geolocation={"latitude": 27.62, "longitude": 83.41}, permissions=["geolocation"])
            ctx.add_init_script("localStorage.setItem('shramsafe.theme','light');localStorage.setItem('shramsafe.lang','en');")
            page = ctx.new_page()
            page.goto(URL, wait_until="networkidle")
            page.click("#mapBtn")
            page.wait_for_selector(".leaflet-tile-loaded", timeout=20000)
            page.click("#mapGps")
            page.wait_for_function("!document.getElementById('mapUse').disabled", timeout=15000)
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1200)
            page.add_style_tag(content=".top{position:static}")  # keep the sticky header out of element shots
            page.locator("#mapPanel" if width == 360 else "#stepWhere").screenshot(path=str(OUT / f"map_panel_{width}.png"))
            print(f"saved docs/screenshots/map_panel_{width}.png")
            ctx.close()
        # "New to this heat?" on the replay day: dots on the dial, legend entry and hour-card note
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        ctx.add_init_script("localStorage.setItem('shramsafe.theme','light');localStorage.setItem('shramsafe.newWorker','1');")
        page = ctx.new_page()
        page.goto(URL + "?city=nepalgunj&work=heavy&lang=en", wait_until="networkidle")
        page.wait_for_selector("#headline:not(:empty)", timeout=15000)
        page.click("#replayBtn")
        page.wait_for_selector(".banner.replay", timeout=10000)
        page.wait_for_timeout(1500)
        page.add_style_tag(content=".top{position:static}")
        page.evaluate("window.scrollTo(0,0)")  # bounding boxes are viewport-relative; clip uses page coords
        page.wait_for_timeout(200)
        d = page.locator(".dial-wrap").bounding_box()
        h = page.locator("#hourCard").bounding_box()
        top = page.locator("#headline").bounding_box()["y"]
        page.screenshot(path=str(OUT / "new_worker_markers.png"), full_page=True,
                        clip={"x": d["x"] - 8, "y": top - 8, "width": h["x"] + h["width"] - d["x"] + 16,
                              "height": max(d["y"] + d["height"], h["y"] + h["height"]) - top + 16})
        print("saved docs/screenshots/new_worker_markers.png")
        ctx.close()
        # work/rest timer (bottom sheet) on today's forecast, clock fast-forwarded to the first water reminder
        ctx = browser.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2)
        ctx.add_init_script("localStorage.setItem('shramsafe.theme','light');")
        page = ctx.new_page()
        page.clock.install()
        page.goto(URL + "?city=nepalgunj&work=heavy&lang=en", wait_until="networkidle")
        page.clock.run_for(3000)
        page.click("#nowCard [data-timer]")
        page.clock.run_for(15 * 60 * 1000 + 2000)
        page.screenshot(path=str(OUT / "timer_360.png"))
        print("saved docs/screenshots/timer_360.png")
        ctx.close()
                # first-run screen (no saved choices) at phone width
        ctx = browser.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2)
        page = ctx.new_page()
        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(800)
        shoot(page, "w360_en_firstrun")
        ctx.close()
        browser.close()
    if problems:
        print("PROBLEMS:", *problems, sep="\n  ")
        sys.exit(1)


if __name__ == "__main__":
    main()
