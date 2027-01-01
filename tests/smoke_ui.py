"""UI smoke test (local mock backend, phone viewport) + screenshots.
usage: (python3 -m http.server 8793 &) ; /workspace/.venv-pw/bin/python tests/smoke_ui.py [base_url]
Pass a live URL to run the same checks against the deployed page (mock backend, so no real data is touched)."""
import sys, os
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8793/"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "screenshots")
os.makedirs(OUT, exist_ok=True)
errors, results = [], []
def ok(name, cond): results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name)
def month(pg, n): return pg.locator(f'.month[data-month="{n}"]')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="en-IE", timezone_id="Europe/Dublin", service_workers="block")
    pg = ctx.new_page()
    pg.on("console", lambda m: m.type == "error" and errors.append(m.text)); pg.on("pageerror", lambda e: errors.append(str(e)))
    dialogs = []
    pg.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
    pg.goto(BASE + "?backend=mock&today=2026-12-27&tab=monthly"); pg.evaluate("localStorage.clear()")
    pg.goto(BASE + "?backend=mock&today=2026-12-27&tab=monthly"); pg.wait_for_selector(".month")
    ok("header date dd/mm/yyyy", "Sunday 27/12/2026" in pg.inner_text("#today"))
    ok("title", pg.title() == "Social plans 2027")
    tabs = pg.locator(".tabs button").all_inner_texts()
    ok("three tabs: 2027 Monthly, Friends, Recipes", len(tabs) == 3 and "2027 Monthly" in tabs[0] and "Friends" in tabs[1] and "Recipes" in tabs[2])
    names = pg.locator(".month h3").all_inner_texts()
    ok("12 months January..December 2027", len(names) == 12 and names[0] == "January 2027" and names[-1] == "December 2027")
    ok("no month highlighted outside 2027", pg.locator(".month.current").count() == 0)
    ok("24 checkboxes: meal + cinema each month", pg.locator("input[data-month-tick]").count() == 24)
    t = pg.inner_text("#view")
    ok("labels Meal out / Cinema trip", t.count("Meal out") == 12 and t.count("Cinema trip") == 12)
    ok("calm tally when empty", "Nothing ticked yet" in t)
    ok("no overdue / red wording", not any(w in t.lower() for w in ["overdue", "missed", "streak", "behind"]))
    ok("no horizontal overflow", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    pg.screenshot(path=f"{OUT}/monthly.png", full_page=True)

    # tick meal in February, cinema in March
    month(pg, 2).locator('input[data-month-tick="meal"]').tap(); pg.wait_for_timeout(300)
    month(pg, 3).locator('input[data-month-tick="cinema"]').tap(); pg.wait_for_timeout(300)
    ok("February meal ticked", month(pg, 2).locator('input[data-month-tick="meal"]').is_checked())
    ok("March cinema ticked", month(pg, 3).locator('input[data-month-tick="cinema"]').is_checked())
    ok("tally updates", "1 meal out · 1 cinema trip so far" in pg.inner_text(".tally"))
    pg.reload(); pg.wait_for_selector(".month")
    ok("ticks persist across reload", month(pg, 2).locator('input[data-month-tick="meal"]').is_checked() and month(pg, 3).locator('input[data-month-tick="cinema"]').is_checked())

    # pencil: add date + note
    month(pg, 2).locator('[data-month-edit="meal"]').tap(); pg.wait_for_selector("#e-date")
    ok("edit sheet title", "Meal out · February 2027" in pg.inner_text("#edit-sheet"))
    ok("sheet shows dd/mm/yyyy hint", "dd/mm/yyyy" in pg.inner_text("#edit-sheet"))
    pg.fill("#e-date", "2027-02-14"); pg.fill("#e-note", "The Ivy")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("meal detail shows dd/mm/yyyy and note", "14/02/2027 · The Ivy" in month(pg, 2).inner_text())
    month(pg, 3).locator('[data-month-edit="cinema"]').tap(); pg.wait_for_selector("#e-note")
    pg.fill("#e-date", "2027-03-20"); pg.fill("#e-note", "Dune: Part Three")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("cinema detail shows date and film", "20/03/2027 · Dune: Part Three" in month(pg, 3).inner_text())
    pg.reload(); pg.wait_for_selector(".month")
    ok("details persist across reload", "14/02/2027 · The Ivy" in month(pg, 2).inner_text())
    # clear
    month(pg, 3).locator('[data-month-edit="cinema"]').tap(); pg.wait_for_selector("[data-clear-plan]")
    pg.tap("[data-clear-plan]"); pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("clear removes date and note, keeps tick", "20/03/2027" not in month(pg, 3).inner_text() and month(pg, 3).locator('input[data-month-tick="cinema"]').is_checked())
    # untick
    month(pg, 2).locator('input[data-month-tick="meal"]').tap(); pg.wait_for_timeout(300)
    ok("untick works", not month(pg, 2).locator('input[data-month-tick="meal"]').is_checked())
    month(pg, 2).locator('input[data-month-tick="meal"]').tap(); pg.wait_for_timeout(300)
    pg.screenshot(path=f"{OUT}/monthly-filled.png", full_page=False)

    # current month highlight in 2027
    pg.goto(BASE + "?backend=mock&today=2027-04-05&tab=monthly"); pg.wait_for_selector(".month")
    ok("April 2027 highlighted when today is in April 2027", pg.locator(".month.current h3").all_inner_texts() == ["April 2027"] and "This month" in month(pg, 4).inner_text())
    pg.screenshot(path=f"{OUT}/monthly-current.png")

    # friends
    pg.goto(BASE + "?backend=mock&today=2027-04-05&tab=friends"); pg.wait_for_selector("[data-add-friend]")
    t = pg.inner_text("#view")
    ok("Closer Circle / Monthly", "Closer Circle" in t and "Monthly" in t)
    ok("Wider Circle / Quarterly", "Wider Circle" in t and "Quarterly" in t)
    ok("empty states", pg.locator(".calm").count() == 2 and pg.locator(".friend").count() == 0)
    ok("+ Add friend button", pg.locator("[data-add-friend]").is_visible())
    pg.screenshot(path=f"{OUT}/friends-empty.png")

    def add(name, circle, date="", note=""):
        pg.tap("[data-add-friend]"); pg.wait_for_selector("#e-name")
        pg.fill("#e-name", name); pg.check(f'input[name=circle][value="{circle}"]')
        if date: pg.fill("#e-last", date)
        if note: pg.fill("#e-note", note)
        pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    add("Sam", "closer", "2027-03-28", "Coffee")
    add("Alex", "closer", "2027-01-10")
    add("Jo", "wider", "2026-11-02", "Maybe a walk")
    add("Kim", "wider")
    lists = pg.locator(".list")
    ok("closer circle has Sam, Alex", lists.nth(0).locator(".friend").count() == 2)
    ok("wider circle has Jo, Kim", lists.nth(1).locator(".friend").count() == 2)
    sam = pg.locator(".friend", has_text="Sam"); alex = pg.locator(".friend", has_text="Alex")
    jo = pg.locator(".friend", has_text="Jo"); kim = pg.locator(".friend", has_text="Kim")
    ok("last caught up dd/mm/yyyy", "Last caught up 28/03/2027" in sam.inner_text())
    ok("note shown", "Coffee" in sam.inner_text())
    ok("not logged yet", "Not logged yet" in kim.inner_text())
    ok("closer: soft cue over a month", "Over a month ago" in alex.inner_text() and "Over a month ago" not in sam.inner_text())
    ok("wider: soft cue over 3 months", "Over 3 months ago" in jo.inner_text())
    ok("alphabetical", lists.nth(0).locator(".name").all_inner_texts() == ["Alex", "Sam"])
    ok("no red overdue badges", pg.locator(".c-over, .c-crit").count() == 0)
    pg.screenshot(path=f"{OUT}/friends.png", full_page=True)

    # caught up today + undo
    alex.locator("[data-caught]").tap(); pg.wait_for_timeout(500)
    ok("caught up today logs today", "Last caught up 05/04/2027" in pg.locator(".friend", has_text="Alex").inner_text())
    ok("undo offered", pg.locator("#toast #undo").is_visible() and "Caught up with Alex" in pg.inner_text("#toast"))
    pg.tap("#toast #undo"); pg.wait_for_timeout(500)
    ok("undo restores previous date", "Last caught up 10/01/2027" in pg.locator(".friend", has_text="Alex").inner_text())
    pg.locator(".friend", has_text="Kim").locator("[data-caught]").tap(); pg.wait_for_timeout(500)
    pg.tap("#toast #undo"); pg.wait_for_timeout(500)
    ok("undo back to not logged", "Not logged yet" in pg.locator(".friend", has_text="Kim").inner_text())

    # edit: rename, switch circle, clear date, note
    pg.locator(".friend", has_text="Sam").locator("[data-edit-friend]").tap(); pg.wait_for_selector("#e-name")
    pg.fill("#e-name", "Sammy"); pg.check('input[name=circle][value="wider"]'); pg.fill("#e-last", ""); pg.fill("#e-note", "Dinner idea")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    sammy = pg.locator(".friend", has_text="Sammy")
    ok("edited name, circle, cleared date, note", sammy.count() == 1 and pg.locator(".list").nth(1).locator(".friend", has_text="Sammy").count() == 1 and "Not logged yet" in sammy.inner_text() and "Dinner idea" in sammy.inner_text())
    pg.reload(); pg.wait_for_selector("[data-add-friend]")
    ok("friends persist across reload", pg.locator(".friend").count() == 4)

    # remove with confirmation
    pg.locator(".friend", has_text="Jo").locator("[data-edit-friend]").tap(); pg.wait_for_selector("[data-delete]")
    pg.tap("[data-delete]"); pg.wait_for_timeout(500)
    ok("remove asks for confirmation", any("Remove Jo" in d for d in dialogs))
    ok("removed", pg.locator(".friend", has_text="Jo").count() == 0)
    pg.screenshot(path=f"{OUT}/friends-after.png", full_page=True)
    ok("no horizontal overflow (friends)", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    ok("no console/page errors", not errors)
    if errors: print(errors)
    b.close()
passed = sum(1 for _, c in results if c)
print(f"{passed}/{len(results)} passed"); sys.exit(0 if passed == len(results) else 1)
