import test from 'node:test';
import assert from 'node:assert/strict';
import { changedStrings } from './build-pack-updates.mjs';

test('keeps new and changed strings only', () => {
  const english = { a: { x: 'One', y: 'Two', z: 'Three', w: 'OK' } };
  const live = { a: { x: 'Un', y: 'Deux vieux', w: 'Bon' } };
  const next = { a: { x: 'Un', y: 'Deux', z: 'Trois', w: 'OK' }, b: { q: 'Neuf' } };
  assert.deepEqual(changedStrings(live, next, english), { a: { y: 'Deux', z: 'Trois', w: 'OK' }, b: { q: 'Neuf' } });
});

test('leaves out a new string that is not translated yet', () => {
  assert.deepEqual(changedStrings({}, { a: { x: 'One' } }, { a: { x: 'One' } }), {});
});
