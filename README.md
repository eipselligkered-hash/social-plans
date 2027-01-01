# Social plans 2027 – shared time with Peter and friends catch-ups

A small, calm, phone-first web app. Plain HTML/CSS/JS, no build step.
Same setup as the Chores, Car and Personal care apps: **Supabase** (same project, same email sign-in) + **GitHub Pages** (free).

Live: <https://eipselligkered-hash.github.io/social-plans/> · Repo: <https://github.com/eipselligkered-hash/social-plans>

## Tabs
* **2027 Monthly** – January to December 2027, one card per month. Each month has two tick boxes, **Meal out** and **Cinema trip**.
  The ✎ button beside each one adds an optional date (dd/mm/yyyy) and a short note (the spot or the film), which then show under the label.
  The current month is marked gently while we're in 2027. A quiet line at the top counts what's been ticked so far.
  Low-pressure on purpose: no overdue flags, streaks or targets, and skipping a month is fine.
* **Friends** – **Closer Circle** (Monthly) and **Wider Circle** (Quarterly). Starts empty. **+ Add friend** adds a name, circle,
  optional "last caught up" date and an optional note / next idea. **Caught up today** logs today's date (Irish time) with an Undo.
  Tap a name to edit it, move it to the other circle, set or clear the date, change the note, or remove it (asks first).
  Each friend shows "Last caught up dd/mm/yyyy" or "Not logged yet", plus at most a soft muted label ("Over a month ago" for the
  closer circle, "Over 3 months ago" for the wider circle). Names are listed A–Z.
* **Recipes** (optional) – a relaxed hobby log of cooking and baking. Starts empty. **+ Add recipe** saves a date (dd/mm/yyyy, today by default),
  the recipe name, **Cooking** or **Baking**, an optional note and an optional **Make again?** answer (Yes, No or leave blank).
  **Edit** and **Delete** are on each entry; deleting asks first and offers Undo. Newest first, with no targets or streaks.
* ⚙ – backup download (JSON), sign out, how to add to the home screen.

Dates are dd/mm/yyyy. "Today" is always the Dublin date, whatever time zone the phone is in. Works offline for viewing
(last data cached on the phone); changes need a connection.

## Data (Supabase project `rwbiizjwvyssdyxjuqan`, same as Chores)
| Table | Columns |
|---|---|
| `social_plans_monthly` | `owner_id` uuid, `year` smallint, `month` smallint (1–12), `meal_done` boolean, `meal_date` date, `meal_note` text, `cinema_done` boolean, `cinema_date` date, `cinema_note` text, `created_at`, `updated_at`. Primary key `(owner_id, year, month)`. |
| `social_plans_friends` | `id` uuid, `owner_id` uuid, `name` text, `circle` text (`closer` or `wider`), `last_caught_up` date, `note` text, `created_at`, `updated_at`. |
| `social_plans_recipes` | `id` uuid, `owner_id` uuid, `made_on` date, `name` text, `kind` text (`cooking` or `baking`), `note` text, `make_again` boolean (nullable), `created_at`, `updated_at`. |

Row-level security is on for all three tables: only the signed-in owner can read or write their rows (`owner_id = (select auth.uid())`),
and `anon` (logged out) has no access at all – same policies as the other apps. All have `updated_at` triggers; friends and recipes have owner indexes
(the monthly primary key already starts with `owner_id`). The page only contains the anon key; the service key is never in the app.

## Setup / deploy
* `supabase/setup.sql` = tables, indexes, RLS, triggers, and the 12 blank months of 2027 for the owner (idempotent – safe to run again;
  applied as the `social_plans_setup` migration). The app also adds the 12 months on first sign-in if an account has none.
* `supabase/recipes.sql` = the Recipes table (also included in `setup.sql`; applied as the `social_plans_recipes` migration).
* GitHub Pages serves the repo root (branch `main`). Bump `VERSION` in `sw.js` when you deploy changes.
* Tests: `npm test` (logic, node) · `python3 -m http.server 8793` then `tests/smoke_ui.py` (phone-sized browser, mock data;
  add a live URL as the first argument to run it against the deployed page, still with mock data) · `tests/recipes_ui.py` (Recipes tab, same usage as `tests/smoke_ui.py`) · `tests/rest_shape.py`
  (real Supabase code path with a stubbed database) · `tests/live_check.py` (live sign-in screen, logged-out database access).
* Add `?backend=mock` to the address to try the app with local, throw-away data; `&today=2027-04-05` pretends it is another day.

## Sign-in
Email code (type the 6-digit code) or the link in the same email. If the link opens another app (Chores) instead, add
`https://eipselligkered-hash.github.io/social-plans/` to Supabase → Authentication → URL Configuration → Redirect URLs; typing the code always works.
