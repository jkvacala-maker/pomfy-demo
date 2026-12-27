import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliverySlots, formatDay, REGIONS, WINDOWS } from '../app/js/delivery.js';

const at = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min);

test('regions and windows', () => {
  assert.ok(REGIONS.find((r) => r.id === 'bratislava'));
  assert.equal(WINDOWS.length, 2);
});

test('cutoff is 14:00 the day before', () => {
  // pondelok 4. 1. 2027
  assert.equal(deliverySlots('bratislava', at(2027, 1, 4, 13, 59))[0].date, '2027-01-05');
  assert.notEqual(deliverySlots('bratislava', at(2027, 1, 4, 14, 1))[0].date, '2027-01-05');
});

test('holidays are skipped (6. 1. 2027 is a Wednesday)', () => {
  const dates = deliverySlots('male-karpaty', at(2027, 1, 1, 9)).map((s) => s.date);
  assert.ok(!dates.includes('2027-01-06'));
  assert.ok(dates.includes('2027-01-13'));
});

test('only region weekdays, within the window', () => {
  const s = deliverySlots('bratislava', at(2027, 1, 4, 9));
  assert.ok(s.every((d) => [2, 5].includes(d.weekday)));
  assert.ok(s.length >= 5 && s.length <= 6);
  assert.ok(s.every((d) => d.date <= '2027-01-25'));
});

test('unknown region falls back to Fridays', () => {
  const s = deliverySlots(undefined, at(2027, 1, 4, 9));
  assert.ok(s.length > 0 && s.every((d) => d.weekday === 5));
});

test('every day has at least one free window, some are taken', () => {
  const all = REGIONS.flatMap((r) => deliverySlots(r.id, at(2027, 1, 4, 9), 8));
  assert.ok(all.every((d) => d.windows.some((w) => w.free)));
  assert.ok(all.some((d) => d.windows.some((w) => !w.free)));
});

test('formatDay', () => {
  assert.equal(formatDay('2026-12-29'), 'utorok 29. 12.');
});

test('formatWhen uses the right preposition', async () => {
  const { formatWhen } = await import('../app/js/delivery.js');
  assert.equal(formatWhen('2026-12-31'), 'vo štvrtok 31. 12.');
  assert.equal(formatWhen('2026-12-30'), 'v stredu 30. 12.');
});

test('regions and windows can come from the winery sheet', async () => {
  const { deliverySlots } = await import('../app/js/delivery.js');
  const regions = [{ id: 'nitra', label: 'Nitra', days: [3], windows: ['9:00 – 12:00'] }];
  const s = deliverySlots('nitra', new Date(2027, 0, 4, 9), 2, { regions, cutoffHour: 12 });
  assert.ok(s.length && s.every((d) => d.weekday === 3 && d.windows.length === 1 && d.windows[0].label === '9:00 – 12:00'));
  // utorok 12. 1. o 12:30 → streda 13. 1. už nie (uzávierka 12:00)
  assert.notEqual(deliverySlots('nitra', new Date(2027, 0, 12, 12, 30), 1, { regions, cutoffHour: 12 })[0]?.date, '2027-01-13');
  // neznámy región pri vlastných regiónoch → prvý región
  assert.equal(deliverySlots('xx', new Date(2027, 0, 4, 9), 2, { regions })[0].weekday, 3);
});

test('pickup days follow opening hours, skip holidays and today', async () => {
  const { pickupSlots } = await import('../app/js/delivery.js');
  const pickup = [{ day: 3, label: '9:00 – 17:00' }, { day: 6, label: '9:00 – 12:00' }];
  const s = pickupSlots(pickup, new Date(2027, 0, 5, 10), 10);
  const dates = s.map((d) => d.date);
  assert.ok(!dates.includes('2027-01-05'));
  assert.ok(!dates.includes('2027-01-06'), 'holiday');
  assert.deepEqual(dates, ['2027-01-09', '2027-01-13']);
  assert.equal(s[0].windows[0].label, '9:00 – 12:00');
  assert.ok(s[0].windows[0].free);
  assert.deepEqual(pickupSlots([], new Date(2027, 0, 5, 10)), []);
});
