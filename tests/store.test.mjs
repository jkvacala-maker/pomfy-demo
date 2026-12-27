import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
};
const { loadState, saveState } = await import('../app/js/store.js');
const CLEAN = { age: false, account: null, cart: {}, mode: null, orders: [], sheetId: '', discounts: {} };
const order = {
  id: 'PMF-1', status: 'new', items: { a: 6 }, lines: [{ id: 'a', name: 'A', qty: 6, unit: 900 }],
  fulfilment: { type: 'pickup', date: '2027-01-09', window: '9:00 – 12:00' }, picked: {}, history: [], totals: { gross: 5400 },
  customer: { type: 'person' }, createdAt: '2026-12-27T10:00:00Z', seen: 'new',
};

test('empty storage gives a clean state', () => {
  mem.clear();
  assert.deepEqual(loadState('pomfy'), CLEAN);
});

test('corrupted storage gives a clean state', () => {
  mem.set('pomfy.age', '{oops');
  mem.set('pomfy.account', '{"type":"hacker"}');
  mem.set('pomfy.cart', '{"1":-3}');
  mem.set('pomfy.mode', '"admin"');
  mem.set('pomfy.orders', '[{"id":1},"x"]');
  mem.set('pomfy.sheet', '42');
  mem.set('pomfy.discounts', '{"mail:a@b.sk":0.9}');
  assert.deepEqual(loadState('pomfy'), CLEAN);
});

test('old orders without status are dropped, valid ones kept', () => {
  mem.clear();
  mem.set('pomfy.orders', JSON.stringify([{ id: 'PMF-DEMO0001', items: { 1: 6 }, slot: { date: '2026-12-16' } }, order]));
  assert.deepEqual(loadState('pomfy').orders.map((o) => o.id), ['PMF-1']);
});

test('state round-trips and is separate per winery', () => {
  mem.clear();
  const s = { age: true, account: { type: 'person', name: 'Eva', email: 'e@x.sk' }, cart: { a: 2 }, mode: 'company', orders: [order], sheetId: 'abc', discounts: { 'ico:36123456': 0.2 } };
  saveState(s, 'pomfy');
  assert.deepEqual(loadState('pomfy'), s);
  assert.deepEqual(loadState('nova-hora'), CLEAN);
});

test('each app has its own account and cart, orders and discounts are shared', () => {
  mem.clear();
  const firm = { age: true, account: { type: 'company', name: 'J', email: 'j@x.sk' }, cart: { a: 6 }, mode: 'company', orders: [order], sheetId: '', discounts: { 'mail:j@x.sk': 0.2 } };
  saveState(firm, 'pomfy', 'firma');
  const shop = loadState('pomfy', 'zakaznik');
  assert.equal(shop.account, null);
  assert.deepEqual(shop.cart, {});
  assert.deepEqual(shop.orders.map((o) => o.id), ['PMF-1']);
  assert.deepEqual(shop.discounts, { 'mail:j@x.sk': 0.2 });
  assert.equal(loadState('pomfy', 'firma').account.name, 'J');
});
