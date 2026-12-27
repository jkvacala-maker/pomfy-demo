import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netPrice, clampQty, step, prefill, orderTotals, servingTemp, CARTON, MAX_QTY } from '../app/js/b2b.js';

const company = { type: 'company' };
const wines = [
  { id: 1, slug: 'a', price: 1230, inStock: true },
  { id: 2, slug: 'b', price: 2460, inStock: false },
  { id: 3, slug: 'c', price: 1000, inStock: true },
];

test('net price is company gross without 23 % VAT', () => {
  assert.equal(netPrice(wines[0], company), Math.round(Math.round(1230 * 0.85) * 100 / 123));
});

test('clampQty handles junk', () => {
  assert.equal(clampQty('abc'), 0);
  assert.equal(clampQty(-5), 0);
  assert.equal(clampQty('10000'), MAX_QTY);
  assert.equal(clampQty('7.9'), 7);
});

test('step moves by cartons and snaps', () => {
  assert.equal(CARTON, 6);
  assert.equal(step(0, 1), 6);
  assert.equal(step(5, 1), 6);
  assert.equal(step(7, 1), 12);
  assert.equal(step(6, -1), 0);
  assert.equal(step(7, -1), 6);
  assert.equal(step(0, -1), 0);
  assert.equal(step(600, 1), 600);
});

test('prefill keeps only existing in-stock wines', () => {
  const last = { items: { 1: 12, 2: 6, 999: 6 } };
  assert.deepEqual(prefill(last, wines), { 1: 12 });
  assert.deepEqual(prefill(null, wines), {});
});

test('orderTotals', () => {
  const t = orderTotals({ 1: 12, 3: 6, 2: 6, 999: 1 }, wines, company);
  assert.equal(t.lines.length, 2);
  assert.equal(t.bottles, 18);
  assert.equal(t.net + t.vat, t.gross);
  assert.equal(t.gross, 12 * Math.round(1230 * 0.85) + 6 * Math.round(1000 * 0.85));
});

test('serving temperature by colour and body', () => {
  assert.equal(servingTemp({ color: 'sparkling', body: 1 }), '6 – 8 °C');
  assert.equal(servingTemp({ color: 'white', body: 3 }), '10 – 12 °C');
  assert.equal(servingTemp({ color: 'red', body: 2 }), '14 – 16 °C');
  assert.equal(servingTemp({ color: 'red', body: 3 }), '16 – 18 °C');
  assert.equal(servingTemp({ color: 'rose', body: 1 }), '8 – 10 °C');
});

test('demo company is a valid company account', async () => {
  const { DEMO_COMPANY } = await import('../app/js/b2b.js');
  const { validateAccount } = await import('../app/js/shop.js');
  assert.equal(DEMO_COMPANY.type, 'company');
  assert.equal(validateAccount(DEMO_COMPANY).ok, true);
});

test('demo order: past delivered Wednesday, real in-stock wines', async () => {
  const { demoOrder } = await import('../app/js/b2b.js');
  const { readFileSync } = await import('node:fs');
  const real = JSON.parse(readFileSync(new URL('../app/data/products.json', import.meta.url), 'utf8'));
  const o = demoOrder(real, new Date(2026, 11, 27, 10));
  assert.equal(o.slot.date, '2026-12-16');
  const ids = Object.keys(o.items);
  assert.ok(ids.length >= 3);
  assert.ok(ids.every((id) => real.find((w) => String(w.id) === id && w.inStock !== false)));
  assert.ok(Object.values(o.items).every((q) => q % 6 === 0));
  assert.equal(o.bottles, Object.values(o.items).reduce((a, b) => a + b, 0));
  assert.ok(o.gross > 0 && typeof o.id === 'string');
});
