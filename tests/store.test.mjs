import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
};
const { loadState, saveState } = await import('../app/js/store.js');

test('empty storage gives a clean state', () => {
  mem.clear();
  assert.deepEqual(loadState(), { age: false, account: null, cart: {} });
});

test('corrupted storage gives a clean state', () => {
  mem.set('pomfy.age', '{oops');
  mem.set('pomfy.account', '{"type":"hacker"}');
  mem.set('pomfy.cart', '{"1":-3}');
  assert.deepEqual(loadState(), { age: false, account: null, cart: {} });
});

test('state round-trips', () => {
  mem.clear();
  const s = { age: true, account: { type: 'person', name: 'Eva', email: 'e@x.sk' }, cart: { 12: 2 } };
  saveState(s);
  assert.deepEqual(loadState(), s);
});
