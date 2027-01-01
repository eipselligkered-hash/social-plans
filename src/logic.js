// Pure helpers (no DOM) - tested in tests/logic.test.js
export const TZ = 'Europe/Dublin';
export const YEAR = 2027;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const CIRCLES = [
  { key: 'closer', label: 'Closer Circle', sub: 'Monthly', months: 1, cue: 'Over a month ago', empty: 'No names here yet. Add the friends you like to catch up with most often, whenever you feel like it.' },
  { key: 'wider', label: 'Wider Circle', sub: 'Quarterly', months: 3, cue: 'Over 3 months ago', empty: 'No names here yet. Add friends you catch up with now and then.' },
];
export const KINDS = {
  meal: { label: 'Meal out', ico: '🍽️', noteLabel: 'Where / spot', placeholder: 'e.g. restaurant or café' },
  cinema: { label: 'Cinema trip', ico: '🎬', noteLabel: 'Film / cinema', placeholder: 'e.g. film or cinema' },
};

const pad = (n) => String(n).padStart(2, '0');
const parse = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = (d) => d.toISOString().slice(0, 10);
// today's date (YYYY-MM-DD) in Ireland, whatever the phone's own time zone is set to
export function dublinToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function fmtDate(isoStr, { long = false } = {}) {
  if (!isoStr) return '';
  const d = parse(isoStr), s = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return long ? `${DAYS[d.getUTCDay()]} ${s}` : s;
}
// dd/mm/yyyy from the recipe form -> YYYY-MM-DD, or null if it isn't a real date
export function parseDisplayDate(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
  if (y < 1000 || mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}
// newest date first; on the same day, the most recently added comes first
export function sortedRecipes(list) {
  return [...list].sort((a, b) => String(b.made_on || '').localeCompare(String(a.made_on || '')) ||
    (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));
}
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export function addMonths(s, n) {   // calendar months; 31/03 − 1 month = 28/02 (or 29/02)
  const d = parse(s), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last)); return iso(d);
}
export const monthName = (year, month) => `${MONTHS[month - 1]} ${year}`;

// ---- monthly shared experiences
// Always 12 cards, January to December, even if a row is missing (the card then behaves as unticked with no details).
export function monthCards(rows, year, today) {
  const [ty, tm] = today.split('-').map(Number);
  return MONTHS.map((name, i) => {
    const month = i + 1;
    const row = rows.find((r) => Number(r.year) === year && Number(r.month) === month) || { year, month, meal_done: false, cinema_done: false, meal_date: null, meal_note: null, cinema_date: null, cinema_note: null };
    return { ...row, year, month, name: `${name} ${year}`, current: ty === year && tm === month };
  });
}
export function yearTally(rows, year) {
  const r = rows.filter((x) => Number(x.year) === year);
  return { meals: r.filter((x) => x.meal_done).length, cinema: r.filter((x) => x.cinema_done).length };
}
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function tallyText(t) {
  if (!t.meals && !t.cinema) return 'Nothing ticked yet – no rush.';
  return `${plural(t.meals, 'meal out', 'meals out')} · ${plural(t.cinema, 'cinema trip', 'cinema trips')} so far`;
}
// the saved date / note shown under a tick, e.g. "14/02/2027 · The Ivy"
export function detailText(row, kind) {
  const d = row[kind + '_date'], n = (row[kind + '_note'] || '').trim();
  return [d ? fmtDate(d) : '', n].filter(Boolean).join(' · ');
}

// ---- friends
// A very soft, neutral cue – only when it has been a while. Never a warning.
export function friendCue(f, today) {
  if (!f.last_caught_up) return '';
  const c = CIRCLES.find((x) => x.key === f.circle) || CIRCLES[0];
  return f.last_caught_up < addMonths(today, -c.months) ? c.cue : '';
}
export const lastText = (f) => (f.last_caught_up ? 'Last caught up ' + fmtDate(f.last_caught_up) : 'Not logged yet');
const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'en-IE', { sensitivity: 'base' }) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
export function friendSections(friends, today) {
  return CIRCLES.map((c) => ({ ...c, friends: friends.filter((f) => f.circle === c.key).sort(byName).map((f) => ({ ...f, cue: friendCue(f, today) })) }));
}
