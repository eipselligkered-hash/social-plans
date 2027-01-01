import { YEAR, CIRCLES, KINDS, dublinToday, fmtDate, parseDisplayDate, sortedRecipes, monthCards, yearTally, tallyText, detailText, lastText, friendSections } from './logic.js?v=1';
import { makeBackend, seedIfEmpty, isMissingTable, T } from './data.js?v=1';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const localToday = () => params.get('today') || dublinToday();   // YYYY-MM-DD, Europe/Dublin
const PROJECT = 'rwbiizjwvyssdyxjuqan';
const DASH = 'https://supabase.com/dashboard/project/' + PROJECT;
const TABS = ['monthly', 'friends', 'recipes'];
const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('sp.' + k) || 'null'); localStorage.setItem('sp.' + k, JSON.stringify(v)); } catch { return null; } };

const be = makeBackend();
const state = { tab: TABS.includes(params.get('tab')) ? params.get('tab') : (TABS.includes(LS('tab')) ? LS('tab') : 'monthly'), db: null, conn: '', seeded: false, day: localToday() };

// ---------- loading, offline cache, connection problems
let loadSeq = 0;
async function refresh() {
  const n = ++loadSeq; let db; state.day = localToday();
  try {
    if (be.kind !== 'mock' && !navigator.onLine) throw new Error('offline');
    db = await withTimeout(be.load());
    if (!state.seeded) { state.seeded = true; if (await seedIfEmpty(be, db)) db = await withTimeout(be.load()); }
  } catch (err) {
    if (n === loadSeq) {
      if (isMissingTable(err)) { state.conn = ''; renderSetup(); throw err; }
      state.conn = connProblem(err); if (state.db) render(); else renderUnreachable();
    }
    throw err;
  }
  if (n !== loadSeq) return;
  state.db = db; state.conn = ''; saveCache(db); render();
}
const withTimeout = (p) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('Timed out reaching the database')), 15000))]);
const isNetErr = (err) => !navigator.onLine || /failed to fetch|networkerror|load failed|network|offline|fetch/i.test(String(err?.message || err));
const connProblem = (err) => (!navigator.onLine ? 'offline' : /jwt|token|not authenticated|auth session/i.test(String(err?.message || err)) ? 'auth' : 'unreachable');
const errMsg = (err) => (isNetErr(err) ? 'You’re offline or the database can’t be reached – not saved. Try again later.' : 'Couldn’t save – ' + (err?.message || err));
const offlineNow = () => be.kind !== 'mock' && !navigator.onLine;
function connMessage() {
  if (state.conn === 'offline') return '<b>You’re offline</b> – showing what was saved on this phone. Changes can’t be saved until you’re back online.';
  if (state.conn === 'auth') return '<b>Your sign-in has expired.</b> <button type="button" class="link" data-relogin>Sign in again</button>';
  return '<b>Can’t reach the database</b> – it may be paused (the free plan pauses after a week unused). Restore it at <a href="' + DASH + '" target="_blank" rel="noopener">supabase.com</a>, then tap Retry.';
}
const connBanner = () => (state.conn && state.conn !== 'updating' ? '<div class="banner conn" role="alert"><span>' + connMessage() + '</span><button type="button" class="ghost" data-retry>Retry</button></div>' : '');
function renderUnreachable() {
  if (!state.conn || state.conn === 'updating') state.conn = navigator.onLine ? 'unreachable' : 'offline';
  header();
  $('#view').innerHTML = '<div class="card conn-card" role="alert"><p>' + connMessage() + '</p><button type="button" class="primary wide" data-retry>Retry</button></div>';
}
function renderSetup() {
  header();
  $('#view').innerHTML = '<div class="card setup"><h2>One-time setup</h2>' +
    '<p>The social plans tables aren’t in the database yet. This takes about a minute and only touches new <code>social_plans_</code> tables.</p>' +
    '<ol><li><button type="button" class="ghost" data-copy-sql>📋 Copy setup SQL</button> <a href="supabase/setup.sql" target="_blank" rel="noopener">(or open it)</a></li>' +
    '<li>Open the <a href="' + DASH + '/sql/new" target="_blank" rel="noopener">Supabase SQL Editor</a>, paste it and tap <b>Run</b>.</li>' +
    '<li>Come back here and tap <b>Retry</b>.</li></ol>' +
    '<button type="button" class="primary wide" data-retry>Retry</button></div>';
}
const cacheKey = () => (be.kind === 'supabase' && be.user?.id ? 'sp.cache.v1.' + be.user.id : null);
function saveCache(db) { const k = cacheKey(); if (k) try { localStorage.setItem(k, JSON.stringify({ saved_at: new Date().toISOString(), db })); } catch { /* full */ } }
function readCache() { const k = cacheKey(); try { return k ? JSON.parse(localStorage.getItem(k) || 'null') : null; } catch { return null; } }
const clearCaches = () => Object.keys(localStorage).filter((k) => k.startsWith('sp.cache.')).forEach((k) => localStorage.removeItem(k));
async function retry() {
  if (!be.ready) return location.reload();
  state.conn = 'updating'; if (state.db) render(); else $('#view').innerHTML = '<p class="empty">Loading…</p>';
  refresh().catch(console.error);
}
const fail = (err) => { console.error(err); toast(errMsg(err)); refresh().catch(() => {}); };
const rows = (t) => state.db?.[t] || [];
const findFriend = (id) => rows(T.friends).find((x) => x.id === id);
const monthRow = (month) => monthCards(rows(T.monthly), YEAR, localToday()).find((m) => m.month === month);

async function act(fn, msg) {
  if (offlineNow()) return fail(new Error('offline'));
  try { await fn(); await refresh(); if (msg) toast(msg); return true; } catch (err) { fail(err); return false; }
}

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast'); clearTimeout(toastTimer);
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button id="undo">Undo</button>' : '');
  t.hidden = false;
  if (undo) $('#undo').onclick = async () => { t.hidden = true; try { await undo(); } catch (err) { fail(err); } };
  toastTimer = setTimeout(() => (t.hidden = true), 6000);
}

function header() {
  $('#today').textContent = fmtDate(localToday(), { long: true }) + (be.kind === 'mock' ? ' · local mock' : '') + (state.conn === 'updating' ? ' · updating…' : '');
  $('#account').textContent = '⚙';
}

// ---------- 2027 Monthly
function planLine(m, kind) {
  const k = KINDS[kind], on = !!m[kind + '_done'], detail = detailText(m, kind);
  return '<div class="plan' + (on ? ' is-on' : '') + '">' +
    '<label class="plan-tick"><input type="checkbox" data-month-tick="' + kind + '"' + (on ? ' checked' : '') + ' aria-label="' + esc(k.label + ', ' + m.name) + '">' +
    '<span class="box" aria-hidden="true">✓</span><span class="plan-text"><span class="plan-name"><span aria-hidden="true">' + k.ico + '</span> ' + k.label + '</span>' +
    (detail ? '<span class="plan-detail">' + esc(detail) + '</span>' : '') + '</span></label>' +
    '<button type="button" class="pencil" data-month-edit="' + kind + '" aria-label="' + (detail ? 'Edit' : 'Add') + ' date and note for ' + esc(k.label + ', ' + m.name) + '">✎</button></div>';
}
function renderMonthly() {
  const today = localToday(), cards = monthCards(rows(T.monthly), YEAR, today);
  let h = '<div class="intro"><h2>Shared time with Peter</h2><p>A meal out and a cinema trip each month, if it happens. Tick them whenever you like – skipping a month is perfectly fine.</p>' +
    '<p class="tally">' + esc(tallyText(yearTally(rows(T.monthly), YEAR))) + '</p></div>';
  h += cards.map((m) => '<section class="card month' + (m.current ? ' current' : '') + '" data-month="' + m.month + '" aria-label="' + esc(m.name) + '">' +
    '<div class="month-head"><h3>' + esc(m.name) + '</h3>' + (m.current ? '<span class="now">This month</span>' : '') + '</div>' +
    planLine(m, 'meal') + planLine(m, 'cinema') + '</section>').join('');
  return h;
}
async function tickMonth(month, kind, on) {
  if (offlineNow()) { render(); return fail(new Error('offline')); }
  const r = rows(T.monthly).find((x) => Number(x.year) === YEAR && Number(x.month) === month);
  if (r) r[kind + '_done'] = on; render();
  try { await be.saveMonth(YEAR, month, { [kind + '_done']: on }); saveCache(state.db); } catch (err) { return fail(err); }
}
function openPlan(month, kind) {
  const m = monthRow(month), k = KINDS[kind];
  const d = sheet(head(k.label + ' · ' + esc(m.name)) +
    '<label class="toggle"><input type="checkbox" id="e-done"' + (m[kind + '_done'] ? ' checked' : '') + '> Done</label>' +
    '<label class="field">Date <small class="muted">optional, dd/mm/yyyy</small><input type="date" id="e-date" value="' + esc(m[kind + '_date'] || '') + '"></label>' +
    '<label class="field">' + k.noteLabel + ' <small class="muted">optional</small><input id="e-note" maxlength="300" value="' + esc(m[kind + '_note'] || '') + '" placeholder="' + esc(k.placeholder) + '"></label>' +
    '<button type="button" class="link clear" data-clear-plan>Clear date and note</button>' + btns(false), async (d) => {
    const patch = { [kind + '_done']: $('#e-done', d).checked, [kind + '_date']: $('#e-date', d).value || null, [kind + '_note']: $('#e-note', d).value.trim() || null };
    await be.saveMonth(YEAR, month, patch);
    return 'Saved';
  });
  $('[data-clear-plan]', d).onclick = () => { $('#e-date', d).value = ''; $('#e-note', d).value = ''; };
}

// ---------- Friends
function friendRow(f) {
  return '<div class="friend" data-id="' + esc(f.id) + '">' +
    '<div class="body" role="button" tabindex="0" data-edit-friend aria-label="Edit ' + esc(f.name) + '"><div class="name">' + esc(f.name) + '</div>' +
    '<div class="meta"><span>' + esc(lastText(f)) + '</span>' + (f.cue ? '<span class="soft">' + esc(f.cue) + '</span>' : '') + '</div>' +
    (f.note ? '<div class="note">' + esc(f.note) + '</div>' : '') + '</div>' +
    '<button type="button" class="caught" data-caught aria-label="Caught up with ' + esc(f.name) + ' today">Caught up<br>today</button></div>';
}
function renderFriends() {
  const secs = friendSections(rows(T.friends), localToday());
  let h = '<div class="intro"><h2>Friends catch-ups</h2><p>A gentle list of people to keep in touch with. Add names whenever you like.</p>' +
    '<button type="button" class="primary wide" data-add-friend>+ Add friend</button></div>';
  for (const s of secs) {
    h += '<div class="sec-row"><h2>' + s.label + '<small>' + s.sub + (s.friends.length ? ' · ' + s.friends.length : '') + '</small></h2></div>';
    h += s.friends.length ? '<div class="list">' + s.friends.map(friendRow).join('') + '</div>' : '<p class="calm">' + s.empty + '</p>';
  }
  return h;
}
async function caughtToday(id) {
  const f = findFriend(id); if (!f) return;
  const prev = f.last_caught_up || null, today = localToday();
  if (offlineNow()) return fail(new Error('offline'));
  try { await be.update(T.friends, id, { last_caught_up: today }); await refresh(); } catch (err) { return fail(err); }
  toast('Caught up with ' + f.name + ' · ' + fmtDate(today), async () => { await be.update(T.friends, id, { last_caught_up: prev }); await refresh(); });
}
function openFriend(it, circle = 'closer') {
  const isNew = !it; it ||= { name: '', circle, last_caught_up: null, note: '' };
  const d = sheet(head(isNew ? 'Add friend' : 'Edit friend') +
    '<label class="field">Name <input id="e-name" required maxlength="120" value="' + esc(it.name) + '" placeholder="e.g. first name"></label>' +
    '<fieldset class="field circles"><legend>Circle</legend>' + CIRCLES.map((c) =>
      '<label class="radio"><input type="radio" name="circle" value="' + c.key + '"' + (it.circle === c.key ? ' checked' : '') + '> <span>' + c.label + ' <small class="muted">' + c.sub + '</small></span></label>').join('') + '</fieldset>' +
    '<label class="field">Last caught up <small class="muted">optional, dd/mm/yyyy – leave empty if not logged yet</small><input type="date" id="e-last" value="' + esc(it.last_caught_up || '') + '"></label>' +
    '<label class="field">Note / next idea <small class="muted">optional</small><textarea id="e-note" rows="3" maxlength="500" placeholder="e.g. coffee, a walk, a film they’d like">' + esc(it.note || '') + '</textarea></label>' +
    btns(isNew ? false : 'Remove'), async (d) => {
    const name = $('#e-name', d).value.trim(); if (!name) { $('#e-err', d).textContent = 'Add a name.'; return false; }
    const patch = { name, circle: ($('input[name=circle]:checked', d) || {}).value || 'closer', last_caught_up: $('#e-last', d).value || null, note: $('#e-note', d).value.trim() || null };
    if (isNew) await be.insert(T.friends, patch); else await be.update(T.friends, it.id, patch);
    return isNew ? 'Added ' + name : 'Saved';
  });
  if (!isNew) {
    $('[data-delete]', d).onclick = async () => {
      if (!confirm('Remove ' + it.name + ' from your friends list?')) return;
      d.close();
      const { id, owner_id, created_at, updated_at, ...copy } = it;
      const done = await act(() => be.remove(T.friends, it.id));
      if (done !== false) toast('Removed ' + it.name, async () => { await be.insert(T.friends, copy); await refresh(); });
    };
  }
  if (isNew) $('#e-name', d).focus();
}

// ---------- Recipes (optional hobby log)
function renderRecipes() {
  const list = sortedRecipes(rows(T.recipes)), unavailable = state.db && state.db[T.recipes] === null;
  let h = '<div class="intro"><h2>Recipes</h2><p>A little notebook for things you cook or bake. Add a recipe whenever you feel like it.</p>' +
    (unavailable ? '' : '<button type="button" class="primary wide" data-add-recipe>+ Add recipe</button>') + '</div>';
  if (unavailable) return h + '<div class="card conn-card" role="alert"><p>Your recipes couldn’t be loaded just now. Your other plans are still available.</p><button type="button" class="ghost" data-retry>Retry</button></div>';
  if (!list.length) return h + '<p class="calm">Nothing here yet. Whenever you make a meal or try a bit of baking, you can jot it down here – along with any tweaks you’d like to remember.</p>';
  h += list.map((r) => '<article class="card recipe" data-id="' + esc(r.id) + '">' +
    '<div class="recipe-body" role="button" tabindex="0" data-edit-recipe aria-label="Edit ' + esc(r.name) + '">' +
    '<h3>' + esc(r.name) + '</h3><div class="recipe-meta"><time datetime="' + esc(r.made_on) + '">' + esc(fmtDate(r.made_on)) + '</time>' +
    '<span class="chip c-opt">' + (r.kind === 'baking' ? 'Baking' : 'Cooking') + '</span>' +
    (r.make_again === true ? '<span class="chip c-done">Make again</span>' : r.make_again === false ? '<span class="chip c-opt">Probably not again</span>' : '') + '</div>' +
    (r.note ? '<p class="recipe-note">' + esc(r.note) + '</p>' : '') + '</div>' +
    '<div class="recipe-actions"><button type="button" class="ghost" data-edit-recipe aria-label="Edit recipe ' + esc(r.name) + '">Edit</button>' +
    '<button type="button" class="ghost" data-delete-recipe aria-label="Delete recipe ' + esc(r.name) + '">Delete</button></div></article>').join('');
  return h;
}
async function deleteRecipe(it, dialog) {
  if (!it || !confirm('Delete ' + it.name + ' from your recipes?')) return;
  if (dialog) dialog.close();
  const { id, owner_id, created_at, updated_at, ...copy } = it;
  const done = await act(() => be.remove(T.recipes, id));
  if (done !== false) toast('Deleted ' + it.name, async () => { await be.insert(T.recipes, copy); await refresh(); });
}
function openRecipe(it) {
  const isNew = !it; it ||= { made_on: localToday(), name: '', kind: 'cooking', note: '', make_again: null };
  const again = it.make_again === true ? 'yes' : it.make_again === false ? 'no' : '';
  let saving = false;
  const d = sheet(head(isNew ? 'Add recipe' : 'Edit recipe') +
    '<label class="field">Recipe name <input id="e-name" required maxlength="120" value="' + esc(it.name) + '" placeholder="e.g. vegetable soup or soda bread"></label>' +
    '<div class="field"><label for="e-recipe-date">Date <small class="muted">dd/mm/yyyy</small></label>' +
    '<div class="recipe-date"><input id="e-recipe-date" type="text" inputmode="numeric" autocomplete="off" required maxlength="10" placeholder="dd/mm/yyyy" value="' + esc(fmtDate(it.made_on)) + '">' +
    '<span class="ghost recipe-calendar"><span aria-hidden="true">📅</span><input type="date" id="e-recipe-picker" aria-label="Choose date from calendar" value="' + esc(it.made_on) + '"></span></div></div>' +
    '<fieldset class="field circles"><legend>Cooking or baking</legend>' + [['cooking', 'Cooking'], ['baking', 'Baking']].map(([v, l]) =>
      '<label class="radio"><input type="radio" name="recipe-kind" value="' + v + '"' + (it.kind === v ? ' checked' : '') + '> <span>' + l + '</span></label>').join('') + '</fieldset>' +
    '<label class="field">Note <small class="muted">optional</small><textarea id="e-note" rows="3" maxlength="1000" placeholder="e.g. flavours, changes or where the recipe came from">' + esc(it.note || '') + '</textarea></label>' +
    '<fieldset class="field circles"><legend>Make again? <small class="muted">optional</small></legend><div class="recipe-again">' +
    [['', 'Leave blank'], ['yes', 'Yes'], ['no', 'No']].map(([v, l]) =>
      '<label class="radio"><input type="radio" name="make-again" value="' + v + '"' + (again === v ? ' checked' : '') + '> <span>' + l + '</span></label>').join('') + '</div></fieldset>' +
    btns(isNew ? false : 'Delete'), async (d) => {
    if (saving) return false;
    const failForm = (msg) => { $('#e-err', d).textContent = msg; return false; };
    const name = $('#e-name', d).value.trim(), made_on = parseDisplayDate($('#e-recipe-date', d).value);
    const kind = ($('input[name=recipe-kind]:checked', d) || {}).value;
    const note = $('#e-note', d).value.trim(), choice = ($('input[name=make-again]:checked', d) || {}).value || '';
    if (!name) return failForm('Add a recipe name.');
    if (name.length > 120) return failForm('Keep the recipe name to 120 characters or fewer.');
    if (!made_on) return failForm('Add a valid date as dd/mm/yyyy.');
    if (kind !== 'cooking' && kind !== 'baking') return failForm('Choose cooking or baking.');
    if (note.length > 1000) return failForm('Keep the note to 1,000 characters or fewer.');
    const patch = { made_on, name, kind, note: note || null, make_again: choice === 'yes' ? true : choice === 'no' ? false : null };
    saving = true;
    try {
      if (isNew) await be.insert(T.recipes, patch); else await be.update(T.recipes, it.id, patch);
    } finally { saving = false; }
    return isNew ? 'Added ' + name : 'Saved';
  });
  $('#e-recipe-picker', d).onchange = (e) => { $('#e-recipe-date', d).value = fmtDate(e.target.value); };
  $('#e-recipe-date', d).oninput = (e) => { $('#e-recipe-picker', d).value = parseDisplayDate(e.target.value) || ''; };
  // delete from the edit sheet
  if (!isNew) $('[data-delete]', d).onclick = () => deleteRecipe(it, d);
  return d;
}
// ---------- main render
function render() {
  header();
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === state.tab));
  const fn = { monthly: renderMonthly, friends: renderFriends, recipes: renderRecipes }[state.tab];
  $('#view').innerHTML = connBanner() + fn();
}

// ---------- sign-in (email code, or the link in the same email)
function renderLogin(msg = '', sentTo = '') {
  header(); $('#account').textContent = '';
  $('#view').innerHTML = '<div class="card login"><h2>Sign in</h2><p class="muted">Same account as the Chores app. We’ll email you a sign-in code – no password needed.</p>' +
    '<form id="login"><input type="email" id="email" required placeholder="you@example.com" autocomplete="email" value="' + esc(sentTo) + '"><button class="' + (sentTo ? 'ghost wide' : 'primary') + '">' + (sentTo ? 'Send again' : 'Send sign-in email') + '</button></form>' +
    (sentTo ? '<form id="code-form"><label class="field">Code from the email <input id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required placeholder="6-digit code"></label>' +
      '<button class="primary wide">Sign in</button></form><p class="muted small">Or open the link in the email on this phone.</p>' : '') +
    '<p class="' + (/Could not|wrong|expired|invalid/i.test(msg) ? 'err' : '') + '">' + esc(msg) + '</p></div>';
  $('#login').onsubmit = async (e) => {
    e.preventDefault(); const email = $('#email').value.trim();
    try { await be.signIn(email); renderLogin('Email sent to ' + email + '.', email); $('#code')?.focus(); } catch (err) { renderLogin('Could not send: ' + err.message, sentTo); }
  };
  const cf = $('#code-form');
  if (cf) cf.onsubmit = async (e) => {
    e.preventDefault(); const code = $('#code').value.replace(/\s+/g, '');
    try { await be.verifyCode(sentTo, code); location.reload(); }
    catch (err) { renderLogin(/expired|invalid/i.test(err.message) ? 'That code is wrong or has expired – check the latest email, or send a new one.' : 'Could not sign in: ' + err.message, sentTo); }
  };
}

// ---------- sheets: add / edit
function sheet(html, onSubmit) {
  const d = $('#edit-sheet');
  d.innerHTML = '<form id="edit-form" novalidate>' + html + '<p class="err" id="e-err"></p></form>';
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  $('#edit-form', d).onsubmit = async (e) => {
    e.preventDefault();
    if (offlineNow()) { $('#e-err', d).textContent = errMsg(new Error('offline')); return; }
    try { const res = await onSubmit(d); if (res === false) return; d.close(); await refresh().catch(() => {}); if (typeof res === 'string') toast(res); else if (res) toast(res.msg, res.undo); }
    catch (err) { $('#e-err', d).textContent = errMsg(err); }
  };
  if (!d.open) d.showModal();
  return d;
}
const head = (t) => '<div class="sheet-head"><h2>' + t + '</h2><button type="button" class="x" data-close aria-label="Close">✕</button></div>';
const btns = (del) => '<div class="row-btns"><button type="button" class="ghost" data-close>Cancel</button><button class="primary">Save</button></div>' + (del ? '<button type="button" class="ghost wide danger" data-delete>🗑 ' + del + '</button>' : '');

// ---------- settings
async function downloadBackup() {
  let db = state.db, note = '';
  try { db = await be.load(); } catch { note = ' (from the copy on this phone – offline)'; }
  const data = { app: 'social-plans', format: 1, exported_at: new Date().toISOString(), account: be.user?.email || null, ...db };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = 'social-plans-backup-' + localToday() + '.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup saved: ' + a.download + note);
}
function openSettings() {
  const d = $('#settings');
  d.innerHTML = '<div class="sheet-head"><h2>Settings</h2><button type="button" class="x" data-close aria-label="Close">✕</button></div>' +
    '<h3>Backup</h3><p class="muted small">A file with your 2027 months, your friends list and your recipes.</p>' +
    '<button type="button" class="ghost wide" id="backup" ' + (state.db ? '' : 'disabled') + '>⬇ Download backup</button>' +
    '<h3>Account</h3><p class="muted small">' + (be.kind === 'mock' ? 'Local mock data (this device only).' : 'Signed in as ' + esc(be.user?.email || '')) + '</p>' +
    '<button type="button" class="ghost wide" id="acct">' + (be.kind === 'mock' ? 'Reset mock data' : 'Sign out') + '</button>' +
    '<p class="muted small">Add to Home Screen: iPhone Safari → Share → Add to Home Screen; Android Chrome → ⋮ → Add to Home screen / Install app.</p>';
  $('[data-close]', d).onclick = () => d.close();
  $('#backup', d).onclick = downloadBackup;
  $('#acct', d).onclick = async () => {
    if (be.kind === 'mock') { if (confirm('Reset the local mock data?')) { be.reset(); location.reload(); } return; }
    if (confirm('Sign out on this phone?')) { clearCaches(); await be.signOut().catch(() => {}); location.reload(); }
  };
  if (!d.open) d.showModal();
}

// ---------- events
const view = $('#view');
view.addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-month-tick]'); if (!cb || !state.db) return;
  const month = Number(cb.closest('[data-month]').dataset.month);
  tickMonth(month, cb.dataset.monthTick, cb.checked);
});
view.addEventListener('click', async (e) => {
  const b = e.target.closest('button'), ds = b?.dataset || {};
  if (ds.retry !== undefined) return retry();
  if (ds.relogin !== undefined) { clearCaches(); await be.signOut().catch(() => {}); return location.reload(); }
  if (ds.copySql !== undefined) {
    try { const sql = await (await fetch('supabase/setup.sql', { cache: 'no-cache' })).text(); await navigator.clipboard.writeText(sql); toast('Copied – now paste it in the SQL Editor'); }
    catch { window.open('supabase/setup.sql', '_blank'); }
    return;
  }
  if (!state.db) return;
  const host = e.target.closest('[data-id]'), id = host?.dataset.id;
  const edit = e.target.closest('[data-month-edit]');
  if (edit) return openPlan(Number(edit.closest('[data-month]').dataset.month), edit.dataset.monthEdit);
  if (ds.addFriend !== undefined) return openFriend(null);
  if (ds.addRecipe !== undefined) return openRecipe(null);
  if (id && state.tab === 'recipes') {
    const recipe = rows(T.recipes).find((x) => x.id === id);
    if (ds.deleteRecipe !== undefined) return deleteRecipe(recipe);
    if (e.target.closest('[data-edit-recipe]') && recipe) return openRecipe(recipe);
    return;
  }
  if (ds.caught !== undefined && id) return caughtToday(id);
  if (e.target.closest('[data-edit-friend]') && id) return openFriend(findFriend(id));
});
view.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); } });
function showTab(tab) { state.tab = tab; LS('tab', tab); $('#toast').hidden = true; if (state.db) render(); scrollTo(0, 0); }
document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$('#account').onclick = () => openSettings();

(async () => {
  try {
    const ok = await be.init();
    be.ready = true;
    if (!ok) return renderLogin();
    const cached = readCache();
    if (cached?.db) { state.db = cached.db; state.conn = 'updating'; render(); }
    let rt; be.onChange(() => { clearTimeout(rt); rt = setTimeout(() => refresh().catch(console.error), 400); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.db) refresh().catch(console.error); });
    window.addEventListener('online', () => { if (state.conn) retry(); });
    window.addEventListener('offline', () => { if (state.db && be.kind !== 'mock') { state.conn = 'offline'; render(); } });
    setInterval(() => { if (state.db && localToday() !== state.day && !$('dialog[open]')) refresh().catch(console.error); }, 30000);
    await refresh().catch(console.error);
  } catch (err) { console.error(err); state.conn = connProblem(err); renderUnreachable(); }
  finally {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
})();
