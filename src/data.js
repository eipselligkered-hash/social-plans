// Data layer: MockBackend (localStorage, this device only) and SupabaseBackend (vendored supabase-js, email code / link, RLS).
// Both expose: init(), user, signIn(email), verifyCode(email, code), signOut(), load() -> { [table]: rows },
//              insert(table, row), update(table, id, patch), remove(table, id), saveMonth(year, month, patch), seedMonths(rows), onChange(cb)
import { MONTH_SEED } from './seed.js?v=1';
import { YEAR } from './logic.js?v=1';
export const T = { monthly: 'social_plans_monthly', friends: 'social_plans_friends', recipes: 'social_plans_recipes' };
export const TABLES = Object.values(T);
export const isMissingTable = (err) => err?.code === 'PGRST205' || err?.code === '42P01' || /could not find the table|does not exist/i.test(String(err?.message || ''));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const AUTH_KEY = 'social-plans-auth';
const now = () => new Date().toISOString();
const MONTH_DEFAULTS = { meal_done: false, meal_date: null, meal_note: null, cinema_done: false, cinema_date: null, cinema_note: null };
const FRIEND_DEFAULTS = { circle: 'closer', last_caught_up: null, note: null };

// First sign-in on a new account: add the 12 blank months of 2027 if the account has none of them yet.
// (Only when there are none, so nothing already saved is ever touched.)
export async function seedIfEmpty(be, db) {
  if ((db[T.monthly] || []).some((r) => Number(r.year) === YEAR)) return false;
  await be.seedMonths(MONTH_SEED);
  return true;
}

export class MockBackend {
  constructor(key = 'sp.mock.v1') { this.key = key; this.kind = 'mock'; this.user = { email: 'local mock (this device only)' }; this.cbs = []; }
  async init() {
    try { this.db = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { this.db = null; }
    this.db ||= Object.fromEntries(TABLES.map((t) => [t, []]));
    this.db[T.recipes] ||= [];
    this.save();
    window.addEventListener('storage', (e) => { if (e.key === this.key && e.newValue) { this.db = JSON.parse(e.newValue); this.cbs.forEach((f) => f()); } });
    return true;
  }
  save() { localStorage.setItem(this.key, JSON.stringify(this.db)); }
  async signIn() {} async verifyCode() {} async signOut() {}
  async load() { return structuredClone(this.db); }
  async insert(t, row) { const r = { id: uid(), created_at: now(), updated_at: now(), ...(t === T.recipes ? { note: null, make_again: null } : FRIEND_DEFAULTS), ...row }; this.db[t].push(r); this.save(); return structuredClone(r); }
  async update(t, id, patch) { const r = this.db[t].find((x) => x.id === id); if (!r) throw new Error('Not found'); Object.assign(r, patch, { updated_at: now() }); this.save(); return structuredClone(r); }
  async remove(t, id) { this.db[t] = this.db[t].filter((x) => x.id !== id); this.save(); }
  async saveMonth(year, month, patch) {
    const M = this.db[T.monthly]; let r = M.find((x) => x.year === year && x.month === month);
    if (!r) { r = { year, month, created_at: now(), ...MONTH_DEFAULTS }; M.push(r); }
    Object.assign(r, patch, { updated_at: now() }); this.save(); return structuredClone(r);
  }
  async seedMonths(rows) {
    for (const r of rows) if (!this.db[T.monthly].some((x) => x.year === r.year && x.month === r.month)) this.db[T.monthly].push({ created_at: now(), updated_at: now(), ...MONTH_DEFAULTS, ...structuredClone(r) });
    this.save();
  }
  onChange(cb) { this.cbs.push(cb); }
  reset() { localStorage.removeItem(this.key); }
}

export class SupabaseBackend {
  constructor(url, anonKey) { this.url = url; this.anonKey = anonKey; this.kind = 'supabase'; this.user = null; }
  async init() {
    const { createClient } = await loadSupabase();
    // own storage key, so signing in or out here doesn't affect the other apps on the same site
    this.sb = createClient(this.url, this.anonKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: AUTH_KEY } });
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token') && h.get('refresh_token')) {
      await this.sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') });
      history.replaceState(null, '', location.pathname + location.search);
    }
    const { data, error } = await this.sb.auth.getSession();
    this.user = data.session?.user || null;
    if (!this.user && error) this.user = savedSessionUser();
    this.sb.auth.onAuthStateChange((_e, s) => { const was = !!this.user; this.user = s?.user || null; if (was !== !!this.user) location.reload(); });
    return !!this.user;
  }
  async signIn(email) {
    const { error } = await this.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: false } });
    if (error) throw error;
  }
  async verifyCode(email, token) { const { error } = await this.sb.auth.verifyOtp({ email, token, type: 'email' }); if (error) throw error; }
  async signOut() { await this.sb.auth.signOut(); }
  async q(p) { const { data, error } = await p; if (error) throw error; return data; }
  async load() {
    const [monthly, friends, recipes] = await Promise.all([
      this.q(this.sb.from(T.monthly).select('*').order('year').order('month')),
      this.q(this.sb.from(T.friends).select('*').order('name')),
      // the optional recipe log shouldn't stop the other tabs from loading
      this.loadRecipes().catch(() => null),
    ]);
    return { [T.monthly]: monthly, [T.friends]: friends, [T.recipes]: recipes };
  }
  async loadRecipes() {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const page = await this.q(this.sb.from(T.recipes).select('*').order('made_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, from + 999));
      all.push(...page);
      if (page.length < 1000) return all;
    }
  }
  async insert(t, row) { return this.q(this.sb.from(t).insert({ id: uid(), owner_id: this.user?.id, ...row }).select().single()); }
  async update(t, id, patch) { return this.q(this.sb.from(t).update(patch).eq('id', id).select().single()); }
  async remove(t, id) { await this.q(this.sb.from(t).delete().eq('id', id)); }
  // months are keyed by (owner, year, month): create the row if it's missing, otherwise change only the given fields
  async saveMonth(year, month, patch) {
    return this.q(this.sb.from(T.monthly).upsert({ owner_id: this.user?.id, year, month, ...patch }, { onConflict: 'owner_id,year,month' }).select().single());
  }
  async seedMonths(rows) {
    await this.q(this.sb.from(T.monthly).upsert(rows.map((r) => ({ ...r, owner_id: this.user?.id })), { onConflict: 'owner_id,year,month', ignoreDuplicates: true }));
  }
  onChange(cb) {
    const ch = this.sb.channel('social-plans');
    TABLES.forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => cb()));
    ch.subscribe();
  }
}

function loadSupabase() {
  if (window.supabase?.createClient) return Promise.resolve(window.supabase);
  return new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = new URL('../vendor/supabase.js?v=1', import.meta.url).href;
    s.onload = () => (window.supabase?.createClient ? ok(window.supabase) : ko(new Error('supabase-js did not load')));
    s.onerror = () => ko(new Error('Could not load supabase-js (offline?)'));
    document.head.appendChild(s);
  });
}
function savedSessionUser() {
  try { const v = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); return v?.user || v?.currentSession?.user || null; } catch { return null; }
}

export function makeBackend(cfg = window.SP_CONFIG || {}) {
  const filled = cfg.supabaseUrl && !cfg.supabaseUrl.includes('YOUR-') && cfg.supabaseAnonKey && !cfg.supabaseAnonKey.includes('YOUR-');
  const mode = new URLSearchParams(location.search).get('backend') || cfg.backend || 'auto';
  if (mode === 'supabase' || (mode === 'auto' && filled)) return new SupabaseBackend(cfg.supabaseUrl, cfg.supabaseAnonKey);
  return new MockBackend();
}
