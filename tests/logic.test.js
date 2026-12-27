import test from 'node:test';
import assert from 'node:assert/strict';
import { dublinToday, fmtDate, addMonths, monthCards, yearTally, tallyText, detailText, friendCue, friendSections, lastText } from '../src/logic.js';

test('dates are dd/mm/yyyy and today is the Dublin date', () => {
  assert.equal(fmtDate('2027-02-04'), '04/02/2027');
  assert.equal(fmtDate('2026-12-27', { long: true }), 'Sunday 27/12/2026');
  assert.equal(dublinToday(new Date('2027-06-30T23:30:00Z')), '2027-07-01');
});
test('addMonths clamps to month end', () => {
  assert.equal(addMonths('2027-03-31', -1), '2027-02-28');
  assert.equal(addMonths('2027-05-15', -3), '2027-02-15');
});
test('12 month cards, current month only highlighted in 2027', () => {
  const rows = [{ year: 2027, month: 3, meal_done: true }];
  const c = monthCards(rows, 2027, '2027-03-10');
  assert.equal(c.length, 12);
  assert.equal(c[0].name, 'January 2027'); assert.equal(c[11].name, 'December 2027');
  assert.deepEqual(c.filter((m) => m.current).map((m) => m.month), [3]);
  assert.equal(c[2].meal_done, true);
  assert.equal(monthCards(rows, 2027, '2026-12-27').filter((m) => m.current).length, 0);
});
test('tally and details', () => {
  const rows = [{ year: 2027, month: 1, meal_done: true, cinema_done: true, meal_date: '2027-01-14', meal_note: 'The Ivy' }, { year: 2027, month: 2, meal_done: true }];
  assert.deepEqual(yearTally(rows, 2027), { meals: 2, cinema: 1 });
  assert.equal(tallyText({ meals: 2, cinema: 1 }), '2 meals out · 1 cinema trip so far');
  assert.equal(tallyText({ meals: 0, cinema: 0 }), 'Nothing ticked yet – no rush.');
  assert.equal(detailText(rows[0], 'meal'), '14/01/2027 · The Ivy');
  assert.equal(detailText(rows[0], 'cinema'), '');
});
test('soft friend cues', () => {
  assert.equal(friendCue({ circle: 'closer', last_caught_up: null }, '2027-05-01'), '');
  assert.equal(friendCue({ circle: 'closer', last_caught_up: '2027-04-20' }, '2027-05-01'), '');
  assert.equal(friendCue({ circle: 'closer', last_caught_up: '2027-03-01' }, '2027-05-01'), 'Over a month ago');
  assert.equal(friendCue({ circle: 'wider', last_caught_up: '2027-03-01' }, '2027-05-01'), '');
  assert.equal(friendCue({ circle: 'wider', last_caught_up: '2027-01-01' }, '2027-05-01'), 'Over 3 months ago');
  assert.equal(lastText({ last_caught_up: null }), 'Not logged yet');
  const s = friendSections([{ name: 'zoe', circle: 'closer' }, { name: 'Amy', circle: 'closer' }, { name: 'Ben', circle: 'wider' }], '2027-05-01');
  assert.deepEqual(s[0].friends.map((f) => f.name), ['Amy', 'zoe']);
  assert.equal(s[1].friends.length, 1); assert.equal(s[1].sub, 'Quarterly');
});
