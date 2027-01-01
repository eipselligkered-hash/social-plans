"""Runs the real Supabase code path with a fake signed-in session and a stubbed database (no real data touched), and checks
the requests the app sends. usage: /workspace/.venv-pw/bin/python tests/rest_shape.py [base_url]"""
import sys, json, base64, time
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8793/"
res = []
def ok(n, c): res.append(bool(c)); print(("PASS " if c else "FAIL ") + n)
UID = "00000000-0000-0000-0000-000000000001"
TABLE = {"social_plans_monthly": [{"owner_id": UID, "year": 2027, "month": m, "meal_done": False, "meal_date": None, "meal_note": None, "cinema_done": False, "cinema_date": None, "cinema_note": None} for m in range(1, 13)],
         "social_plans_friends": [{"id": "33333333-3333-4333-8333-333333333333", "owner_id": UID, "name": "Sam", "circle": "closer", "last_caught_up": None, "note": None}]}
log = []
def route(r):
    req = r.request; u = urlparse(req.url); tbl = u.path.split("/")[-1]; q = parse_qs(u.query)
    log.append((req.method, tbl, q, req.headers.get("prefer", ""), req.post_data))
    if req.method == "GET": return r.fulfill(status=200, content_type="application/json", body=json.dumps(TABLE.get(tbl, [])))
    if req.method in ("POST", "PATCH"):
        body = json.loads(req.post_data or "{}"); body = body[0] if isinstance(body, list) else body
        if "vnd.pgrst.object" in r.request.headers.get("accept", ""): return r.fulfill(status=200, content_type="application/json", body=json.dumps(body))
        return r.fulfill(status=201, content_type="application/json", body="[]")
    return r.fulfill(status=204, body="")
def body_of(l):
    b = json.loads(l[4] or "{}"); return b[0] if isinstance(b, list) else b
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-IE", service_workers="block")
    b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    exp = int(time.time()) + 36000
    tok = b64({"alg": "HS256", "typ": "JWT"}) + "." + b64({"sub": UID, "role": "authenticated", "exp": exp}) + ".x"
    sess = {"access_token": tok, "refresh_token": "r", "expires_at": exp, "expires_in": 36000, "token_type": "bearer", "user": {"id": UID, "email": "test@example.com"}}
    ctx.add_init_script(f"localStorage.setItem('social-plans-auth', {json.dumps(json.dumps(sess))})")
    ctx.route("**/rest/v1/**", route); ctx.route("**/realtime/**", lambda r: r.abort()); ctx.route("**/auth/v1/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(sess["user"])))
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE + "?today=2027-02-10&tab=monthly"); pg.wait_for_selector(".month")
    ok("signed-in: 12 months from the database", pg.locator(".month").count() == 12)
    ok("existing account: nothing re-seeded", not [l for l in log if l[0] == "POST"])
    log.clear()
    pg.locator('.month[data-month="2"] input[data-month-tick="meal"]').tap(); pg.wait_for_timeout(600)
    ups = [l for l in log if l[0] == "POST" and l[1] == "social_plans_monthly"]
    bd = body_of(ups[0]) if ups else {}
    ok("tick = upsert on (owner_id,year,month)", ups and ups[0][2].get("on_conflict") == ["owner_id,year,month"] and "ignore-duplicates" not in ups[0][3])
    ok("tick body: owner, 2027, month 2, meal_done true, nothing else", bd.get("owner_id") == UID and bd.get("year") == 2027 and bd.get("month") == 2 and bd.get("meal_done") is True and "cinema_done" not in bd)
    log.clear()
    pg.locator('.month[data-month="5"] [data-month-edit="cinema"]').tap(); pg.wait_for_selector("#e-note")
    pg.fill("#e-date", "2027-05-09"); pg.fill("#e-note", "Film night")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(600)
    ups = [l for l in log if l[0] == "POST" and l[1] == "social_plans_monthly"]; bd = body_of(ups[0]) if ups else {}
    ok("details save: cinema date + note on month 5", bd.get("month") == 5 and bd.get("cinema_date") == "2027-05-09" and bd.get("cinema_note") == "Film night" and bd.get("cinema_done") is False)
    log.clear()
    pg.click("[data-tab=friends]"); pg.wait_for_selector(".friend")
    pg.locator(".friend [data-caught]").tap(); pg.wait_for_timeout(600)
    pats = [l for l in log if l[0] == "PATCH" and l[1] == "social_plans_friends"]
    ok("caught up today = PATCH last_caught_up today", pats and json.loads(pats[0][4]) == {"last_caught_up": "2027-02-10"} and pats[0][2].get("id") == ["eq.33333333-3333-4333-8333-333333333333"])
    pg.tap("#toast #undo"); pg.wait_for_timeout(600)
    pats = [l for l in log if l[0] == "PATCH" and l[1] == "social_plans_friends"]
    ok("undo = PATCH last_caught_up back to previous (null)", len(pats) == 2 and json.loads(pats[1][4]) == {"last_caught_up": None})
    log.clear()
    pg.tap("[data-add-friend]"); pg.wait_for_selector("#e-name"); pg.fill("#e-name", "Jo"); pg.check('input[name=circle][value="wider"]')
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(600)
    posts = [l for l in log if l[0] == "POST" and l[1] == "social_plans_friends"]; bd = body_of(posts[0]) if posts else {}
    ok("add friend = POST with owner, name, circle", bd.get("owner_id") == UID and bd.get("name") == "Jo" and bd.get("circle") == "wider")
    ok("no page errors", not errs)
    # Recipes through the real Supabase client, with a stubbed database
    log.clear()
    pg.click("[data-tab=recipes]"); pg.wait_for_selector("[data-add-recipe]")
    pg.tap("[data-add-recipe]"); pg.fill("#e-name", "Soda bread"); pg.check('input[name=recipe-kind][value="baking"]')
    pg.fill("#e-recipe-date", "09/02/2027"); pg.fill("#e-note", "Lovely crust"); pg.check('input[name=make-again][value="yes"]')
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(600)
    posts = [l for l in log if l[0] == "POST" and l[1] == "social_plans_recipes"]; bd = body_of(posts[0]) if posts else {}
    ok("add recipe = POST with owner and recipe fields", bd.get("owner_id") == UID and bd.get("name") == "Soda bread" and bd.get("kind") == "baking" and bd.get("made_on") == "2027-02-09" and bd.get("note") == "Lovely crust" and bd.get("make_again") is True and "circle" not in bd)
    TABLE["social_plans_recipes"] = [{"id": "44444444-4444-4444-8444-444444444444", "owner_id": UID, "name": "Soda bread", "kind": "baking", "made_on": "2027-02-09", "note": None, "make_again": None, "created_at": "2027-02-09T12:00:00Z"}]
    pg.goto(BASE + "?today=2027-02-10&tab=recipes"); pg.wait_for_selector(".recipe")
    ok("recipes load = GET newest first", any(l[0] == "GET" and l[1] == "social_plans_recipes" and l[2].get("order", [""])[0].startswith("made_on.desc") for l in log))
    log.clear()
    pg.tap("button[data-edit-recipe]"); pg.fill("#e-name", "Brown soda bread"); pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(600)
    pats = [l for l in log if l[0] == "PATCH" and l[1] == "social_plans_recipes"]
    ok("edit recipe = PATCH by id", pats and pats[0][2].get("id") == ["eq.44444444-4444-4444-8444-444444444444"] and body_of(pats[0]).get("name") == "Brown soda bread" and body_of(pats[0]).get("make_again", "missing") is None)
    pg.on("dialog", lambda d: d.accept())
    pg.tap("[data-delete-recipe]"); pg.wait_for_timeout(600)
    dels = [l for l in log if l[0] == "DELETE" and l[1] == "social_plans_recipes"]
    ok("delete recipe = DELETE by id", dels and dels[0][2].get("id") == ["eq.44444444-4444-4444-8444-444444444444"])
    ok("recipes: no page errors", not errs)

    # brand-new account: no months -> client seeds the 12 months of 2027, friends stay empty
    TABLE["social_plans_monthly"] = []; TABLE["social_plans_friends"] = []
    log.clear(); pg.goto(BASE + "?today=2027-02-10&tab=monthly"); pg.wait_for_timeout(1500)
    seeds = [l for l in log if l[0] == "POST"]
    rows = json.loads(seeds[0][4]) if seeds else []
    ok("empty account seeds 12 months of 2027 only", len(seeds) == 1 and seeds[0][1] == "social_plans_monthly" and len(rows) == 12 and sorted(r["month"] for r in rows) == list(range(1, 13)) and all(r["owner_id"] == UID and r["year"] == 2027 for r in rows) and seeds[0][2].get("on_conflict") == ["owner_id,year,month"] and "ignore-duplicates" in seeds[0][3])
    b.close()
print(f"{sum(res)}/{len(res)} passed"); sys.exit(0 if all(res) else 1)
