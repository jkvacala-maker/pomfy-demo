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
