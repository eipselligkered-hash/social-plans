"""Checks of the deployed app that need no sign-in: the page serves, shows the sign-in screen, the service worker registers,
and the database refuses logged-out (anon) requests for both social_plans_ tables.
usage: /workspace/.venv-pw/bin/python tests/live_check.py https://eipselligkered-hash.github.io/social-plans/"""
import sys, re, json, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "https://eipselligkered-hash.github.io/social-plans/"
res = []
def ok(n, c): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n)
cfg = urllib.request.urlopen(BASE + "config.js").read().decode()
URL = re.search(r"supabaseUrl: '([^']+)'", cfg).group(1); KEY = re.search(r"supabaseAnonKey: '([^']+)'", cfg).group(1)
ok("config holds only the anon key", json.loads(__import__('base64').urlsafe_b64decode(KEY.split('.')[1] + '==')).get('role') == 'anon' and len(re.findall(r"eyJ[\w-]+\.[\w-]+\.[\w-]+", cfg)) == 1)
for t, col in [("social_plans_monthly", "month"), ("social_plans_friends", "circle"), ("social_plans_recipes", "kind")]:
    for method, data in [("GET", None), ("POST", b"{}"), ("PATCH", b'{"meal_note":"x"}' if t.endswith("monthly") else b'{"note":"x"}'), ("DELETE", None)]:
        req = urllib.request.Request(f"{URL}/rest/v1/{t}?{col}=not.is.null" if method != "POST" else f"{URL}/rest/v1/{t}", data=data, method=method,
                                     headers={"apikey": KEY, "Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
        try: urllib.request.urlopen(req); code = 200
        except urllib.error.HTTPError as e: code = e.code
        ok(f"anon {method} {t} refused ({code})", code in (401, 403))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-IE")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(BASE); pg.wait_for_selector(".login")
    ok("live: sign-in screen", "Send sign-in email" in pg.inner_text("#view"))
    pg.wait_for_timeout(500)
    ok("live: Recipes tab available", pg.locator("[data-tab=recipes]").is_visible())
    ok("live: no page or console errors", not errs)
    pg.wait_for_timeout(1500)
    ok("live: service worker registered", pg.evaluate("navigator.serviceWorker.getRegistrations().then(r=>r.length)") >= 1)
    ok("live: manifest + icon load", pg.evaluate("fetch('manifest.webmanifest').then(r=>r.ok)") and pg.evaluate("fetch('icons/icon-192.png').then(r=>r.ok)"))
    pg.screenshot(path="screenshots/live-login.png")
    b.close()
print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
