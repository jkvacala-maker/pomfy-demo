import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrder, togglePicked, allPicked, advance, nextAction, statusLabel, notificationFor, pickList, makeOrderId, isOpen } from '../app/js/orders.js';

const wines = [
  { id: 'a', name: 'Rizling', price: 1000, inStock: true },
  { id: 'b', name: 'Pinot', price: 2000, inStock: true },
];
const now = new Date(2027, 0, 4, 9);
const person = { type: 'person', name: 'Eva', email: 'e@x.sk' };
const company = { type: 'company', name: 'Ján', email: 'j@x.sk', companyName: 'Bistro s.r.o.', address: 'Hlavná 1', city: 'Pezinok' };
const settings = { address: 'Pezinská 7', city: 'Vinosady' };

const mk = (account, fulfilment, items = { a: 6, b: 2 }) => createOrder({ id: 'T-1', account, items, wines, fulfilment, now });

test('order id has winery prefix', () => {
  assert.match(makeOrderId('PMF', now), /^PMF-\d{6}$/);
});

test('createOrder snapshots lines and totals', () => {
  const o = mk(person, { type: 'courier', address: 'Kvetná 2', city: 'Trnava' });
  assert.equal(o.status, 'new');
  assert.deepEqual(o.lines.map((l) => [l.id, l.qty, l.name]), [['a', 6, 'Rizling'], ['b', 2, 'Pinot']]);
  assert.equal(o.totals.bottles, 8);
  assert.equal(o.totals.subtotal, 10000);
  assert.equal(o.totals.shipping, 0);
  assert.equal(o.customer.name, 'Eva');
  const small = mk(person, { type: 'courier' }, { a: 1 });
  assert.equal(small.totals.shipping, 490);
  assert.equal(mk(person, { type: 'pickup', date: '2027-01-09', window: '9:00 – 12:00' }, { a: 1 }).totals.shipping, 0);
  const c = mk(company, { type: 'delivery', date: '2027-01-06', window: '8:00 – 11:00' });
  assert.equal(c.totals.gross, 6 * 850 + 2 * 1700);
  assert.equal(c.totals.net + c.totals.vat, c.totals.gross);
  assert.equal(c.totals.discountRate, 0.15);
  const vip = createOrder({ id: 'T-9', account: person, items: { a: 6 }, wines, fulfilment: { type: 'courier' }, now, rate: 0.25 });
  assert.equal(vip.totals.discount, 1500);
  assert.equal(vip.totals.gross, 4500 + 490);
  assert.equal(vip.lines[0].unit, 1000);
});

test('ready only after everything is picked', () => {
  let o = mk(company, { type: 'delivery', date: '2027-01-06', window: '8:00 – 11:00' });
  assert.equal(nextAction(o).enabled, false);
  assert.equal(advance(o, now).status, 'new');
  o = togglePicked(o, 'a', now);
  assert.equal(o.status, 'preparing');
  assert.equal(allPicked(o), false);
  assert.equal(advance(o, now).status, 'preparing');
  o = togglePicked(o, 'b', now);
  assert.equal(allPicked(o), true);
  o = advance(o, now);
  assert.equal(o.status, 'ready');
  assert.equal(nextAction(o).label, 'Odchod na cestu');
  o = advance(o, now);
  assert.equal(o.status, 'shipped');
  assert.equal(statusLabel(o), 'Na ceste');
  o = advance(o, now);
  assert.equal(o.status, 'done');
  assert.equal(nextAction(o), null);
  assert.deepEqual(o.history.map((h) => h.status), ['new', 'preparing', 'ready', 'shipped', 'done']);
});

test('unpicking after ready is ignored, toggle works while preparing', () => {
  let o = togglePicked(mk(person, { type: 'courier' }), 'a', now);
  o = togglePicked(o, 'a', now);
  assert.equal(o.picked.a, undefined);
  o = advance(togglePicked(togglePicked(o, 'a', now), 'b', now), now);
  assert.equal(o.status, 'ready');
  assert.equal(togglePicked(o, 'a', now).picked.a, true);
});

test('pickup: ready notifies, then done = picked up', () => {
  let o = mk(person, { type: 'pickup', date: '2027-01-09', window: '9:00 – 12:00' });
  o = advance(togglePicked(togglePicked(o, 'a', now), 'b', now), now);
  assert.equal(statusLabel(o), 'Pripravená na vyzdvihnutie');
  const n = notificationFor(o, settings, now);
  assert.match(n.title, /vyzdvihnutie/);
  assert.match(n.body, /v sobotu 9\. 1\./);
  assert.match(n.body, /Pezinská 7, Vinosady/);
  assert.equal(nextAction(o).label, 'Vyzdvihnuté');
  o = advance(o, now);
  assert.equal(statusLabel(o), 'Vyzdvihnutá');
});

test('shipped notification for delivery says today when it is today', () => {
  let o = mk(company, { type: 'delivery', date: '2027-01-04', window: '8:00 – 11:00' });
  o = advance(advance(togglePicked(togglePicked(o, 'a', now), 'b', now), now), now);
  const n = notificationFor(o, settings, now);
  assert.match(n.title, /na ceste/);
  assert.match(n.body, /dnes medzi 8:00 – 11:00/);
  assert.match(n.body, /Hlavná 1, Pezinok/);
  assert.equal(notificationFor(mk(person, { type: 'courier' }), settings, now), null);
});

test('courier shipped notification', () => {
  let o = mk(person, { type: 'courier', address: 'Kvetná 2', city: 'Trnava' });
  o = advance(advance(togglePicked(togglePicked(o, 'a', now), 'b', now), now), now);
  assert.equal(statusLabel(o), 'U kuriéra');
  assert.match(notificationFor(o, settings, now).body, /kuriér/i);
});

test('pickList sums open orders by wine', () => {
  const o1 = mk(company, { type: 'delivery', date: '2027-01-06', window: '8:00 – 11:00' });
  const o2 = { ...mk(person, { type: 'pickup', date: '2027-01-09', window: '9:00 – 12:00' }, { a: 3 }), id: 'T-2' };
  const done = { ...o1, id: 'T-3', status: 'done' };
  const list = pickList([o1, o2, done]);
  assert.deepEqual(list.map((x) => [x.id, x.qty, x.orders]), [['a', 9, 2], ['b', 2, 1]]);
  assert.deepEqual(pickList([o1, o2], '2027-01-09').map((x) => [x.id, x.qty]), [['a', 3]]);
  assert.equal(isOpen(done), false);
});
