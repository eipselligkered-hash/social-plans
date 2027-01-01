import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDisplayDate, sortedRecipes } from '../src/logic.js';

test('recipe dates parse as dd/mm/yyyy and reject impossible dates', () => {
  assert.equal(parseDisplayDate('04/02/2027'), '2027-02-04');
  assert.equal(parseDisplayDate('29/02/2028'), '2028-02-29');
  for (const bad of ['', '29/02/2027', '31/04/2027', '00/01/2027', '01/13/2027', '2027-01-01']) assert.equal(parseDisplayDate(bad), null);
});
test('recipes sort newest first without changing the original list', () => {
  const a = { name: 'a', made_on: '2027-01-01', created_at: '2027-01-01T10:00:00Z' };
  const b = { name: 'b', made_on: '2027-01-02', created_at: '2027-01-02T10:00:00Z' };
  const c = { name: 'c', made_on: '2027-01-02', created_at: '2027-01-02T11:00:00+00:00' };
  const list = [a, b, c];
  assert.deepEqual(sortedRecipes(list).map((r) => r.name), ['c', 'b', 'a']);
  assert.deepEqual(list.map((r) => r.name), ['a', 'b', 'c']);
});
