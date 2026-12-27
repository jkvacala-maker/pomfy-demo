import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBundled } from './helpers.mjs';
import { demoCompany, demoHistory, demoInbox } from '../app/js/demo.js';
import { validateAccount } from '../app/js/shop.js';
import { isOpen } from '../app/js/orders.js';

const now = new Date(2026, 11, 27, 10);

for (const id of ['pomfy', 'nova-hora']) {
  const w = loadBundled(id);

  test(`${id}: demo company is valid and lives at the winery`, () => {
    const c = demoCompany(w.settings, w.regions);
    assert.equal(validateAccount(c).ok, true);
    assert.equal(c.demo, true);
    assert.match(c.companyName, /Demo s\.r\.o\.$/);
    assert.ok(w.regions.some((r) => r.id === c.region));
  });

  test(`${id}: demo history is one delivered order on a past route day`, () => {
    const c = demoCompany(w.settings, w.regions);
    const [o] = demoHistory(w, c, now);
    assert.equal(o.status, 'done');
    assert.ok(o.fulfilment.date < '2026-12-21');
    const region = w.regions.find((r) => r.id === c.region);
    const [y, m, d] = o.fulfilment.date.split('-').map(Number);
    assert.ok(region.days.includes(new Date(y, m - 1, d).getDay()));
    assert.ok(o.lines.length >= 3 && o.lines.every((l) => l.qty % 6 === 0));
    assert.ok(o.id.startsWith(w.settings.orderPrefix + '-'));
  });

  test(`${id}: demo inbox has open orders of every fulfilment type`, () => {
    const inbox = demoInbox(w, now);
    assert.deepEqual(inbox.map((o) => o.fulfilment.type).sort(), ['courier', 'delivery', 'pickup']);
    assert.ok(inbox.every((o) => isOpen(o) && o.status === 'new' && o.lines.length));
    assert.equal(new Set(inbox.map((o) => o.id)).size, 3);
  });
}
