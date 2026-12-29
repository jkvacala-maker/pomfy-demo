import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWine, toRegion, toPickup, toSettings, rateFor, orderView, stockLevel, toItems, validateOrg, inviteLink, joinLink, shortTime } from '../app/js/platform/model.js';
import * as M from '../app/js/platform/model.js';
import { statusLabel, nextAction } from '../app/js/orders.js';

test('database rows map to the shapes the demo modules use', () => {
  assert.equal(toWine({ id: 'u', slug: 's', name: 'N', price: 900, available: false, category: 'biele' }).inStock, false);
  assert.deepEqual(toRegion({ id: 'r', code: 'ba', name: 'Bratislava', days: [2, 5], windows: ['8:00 – 11:00'] }), { id: 'ba', uuid: 'r', label: 'Bratislava', days: [2, 5], windows: ['8:00 – 11:00'] });
  assert.equal(shortTime('09:00:00'), '9:00');
  assert.deepEqual(toPickup([{ weekday: 6, opens: '09:00:00', closes: '12:00:00' }, { weekday: 1, opens: '09:00', closes: '17:00' }]), [{ day: 1, label: '9:00 – 17:00' }, { day: 6, label: '9:00 – 12:00' }]);
  assert.equal(toSettings({ name: 'A', short_name: 'B', company_discount: '0.10', cutoff_hour: 14 }).companyDiscount, 0.1);
});

test('discount: individual rate wins (even 0), otherwise winery standard for companies, 0 for persons', () => {
  const w = { company_discount: 0.1 };
  assert.equal(rateFor({ discount_rate: 0 }, w, true), 0);
  assert.equal(rateFor({ discount_rate: 0.25 }, w, false), 0.25);
  assert.equal(rateFor({ discount_rate: null }, w, true), 0.1);
  assert.equal(rateFor(null, w, false), 0);
});

test('orderView works with the demo order helpers', () => {
  const o = orderView({ id: 'o', number: 'PMF-00001', status: 'ready', fulfilment_type: 'pickup', fulfilment: { date: '2027-01-09' }, lines: [{ id: 'w', name: 'R', qty: 6, unit: 1000 }], picked: { w: true }, totals: { gross: 6000 } });
  assert.equal(statusLabel(o), 'Pripravená na vyzdvihnutie');
  assert.equal(nextAction(o).label, 'Vyzdvihnuté');
});

test('stock level, cart items, company validation and links', () => {
  assert.equal(stockLevel({ stock: null, low_stock: 12 }), 'untracked');
  assert.equal(stockLevel({ stock: 0, low_stock: 12 }), 'out');
  assert.equal(stockLevel({ stock: 12, low_stock: 12 }), 'low');
  assert.equal(stockLevel({ stock: 13, low_stock: 12 }), 'ok');
  assert.deepEqual(toItems({ a: '6', b: 0, c: -1, d: 2.7, e: 9999 }), { a: 6, d: 2, e: 600 });
  const v = validateOrg({ name: ' Bistro ', ico: '12 345 678', address: 'Hlavná 1', city: 'Pezinok' });
  assert.equal(v.ok, true);
  assert.equal(v.value.ico, '12345678');
  assert.ok(validateOrg({ name: '', ico: '1' }).errors.ico);
  assert.equal(inviteLink('https://a/platforma/', 'abc'), 'https://a/platforma/#/pozvanka/abc');
  assert.equal(joinLink('https://a/platforma/', 'pomfy', 'VINO 24'), 'https://a/platforma/#/pridat/pomfy/VINO%2024');
});

test('hourSlots splits opening hours into one-hour pickup windows', () => {
  assert.deepEqual(M.hourSlots('9:00 – 12:00'), ['9:00 – 10:00', '10:00 – 11:00', '11:00 – 12:00']);
  assert.deepEqual(M.hourSlots('9:30 – 11:00'), ['9:30 – 10:30', '10:30 – 11:00']);
  assert.deepEqual(M.hourSlots('podľa dohody'), ['podľa dohody']);
  assert.deepEqual(M.hourSlots(''), []);
});

test('orderProgress marks done, current and future steps per fulfilment type', () => {
  const ev = [{ status: 'new', at: 'a' }, { status: 'preparing', at: 'b' }];
  assert.deepEqual(M.orderProgress('preparing', 'pickup', ev).map((s) => s.state), ['done', 'now', 'todo', 'todo']);
  assert.equal(M.orderProgress('preparing', 'pickup', ev)[1].at, 'b');
  assert.deepEqual(M.orderProgress('done', 'courier').map((s) => s.state), ['done', 'done', 'done', 'done', 'done']);
  assert.equal(M.orderProgress('shipped', 'delivery')[3].label, 'Na ceste');
  const c = M.orderProgress('cancelled', 'pickup', [{ status: 'new', at: 'a' }, { status: 'cancelled', at: 'z' }]);
  assert.deepEqual(c.map((s) => [s.status, s.state]), [['new', 'done'], ['cancelled', 'cancelled']]);
});
