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
  assert.deepEqual(loadState(), { age: false, account: null, cart: {}, mode: null, orders: [] });
});

test('corrupted storage gives a clean state', () => {
  mem.set('pomfy.age', '{oops');
  mem.set('pomfy.account', '{"type":"hacker"}');
  mem.set('pomfy.cart', '{"1":-3}');
  mem.set('pomfy.mode', '"admin"');
  mem.set('pomfy.orders', '[{"id":1},"x"]');
  assert.deepEqual(loadState(), { age: false, account: null, cart: {}, mode: null, orders: [] });
});

test('state round-trips', () => {
  mem.clear();
  const s = { age: true, account: { type: 'person', name: 'Eva', email: 'e@x.sk' }, cart: { 12: 2 }, mode: 'company',
    orders: [{ id: 'PMF-1', items: { 12: 6 }, slot: { date: '2027-01-05', window: '8:00 – 11:00' }, createdAt: '2026-12-27T10:00:00Z' }] };
  saveState(s);
  assert.deepEqual(loadState(), s);
});
