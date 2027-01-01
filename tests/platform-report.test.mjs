import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, reportView, monthLabel } from '../app/js/platform/report.js';

test('periodRange: 7 dní, 30 dní, mesiac, rok', () => {
  const t = new Date(2027, 2, 15);
  assert.deepEqual([periodRange('7d', t).from, periodRange('7d', t).to], ['2027-03-09', '2027-03-15']);
  assert.equal(periodRange('30d', t).from, '2027-02-14');
  assert.equal(periodRange('mesiac', t).from, '2027-03-01');
  assert.equal(periodRange('rok', t).from, '2027-01-01');
  assert.equal(periodRange('nezname', t).key, '30d');
});

test('monthLabel', () => assert.equal(monthLabel('2027-01'), 'január 2027'));

const raw = {
  days: [
    { day: '2027-01-01', orders: 2, bottles: 5, gross: 6900, p_orders: 1, p_gross: 3300, c_orders: 1, c_gross: 3600 },
    { day: '2027-01-02', orders: 1, bottles: 6, gross: 6000, p_orders: 0, p_gross: 0, c_orders: 1, c_gross: 6000 },
  ],
  wines: [
    { month: '2027-01', seg: 'p', wine: 'a', name: 'Rizling', bottles: 3, revenue: 3300 },
    { month: '2027-01', seg: 'c', wine: 'b', name: 'Frankovka', bottles: 8, revenue: 9600 },
    { month: '2027-01', seg: 'c', wine: 'a', name: 'Rizling', bottles: 1, revenue: 1000 },
  ],
};

test('reportView: súčty za osoby a firmy', () => {
  const v = reportView(raw);
  assert.deepEqual(v.totals.all, { orders: 3, gross: 12900, avg: 4300, bottles: 11 });
  assert.deepEqual(v.totals.p, { orders: 1, gross: 3300, avg: 3300 });
  assert.equal(v.totals.c.orders, 2);
  assert.equal(v.byMonth, false);
  assert.deepEqual(v.series.map((s) => s.key), ['2027-01-02', '2027-01-01']);
});

test('reportView: poradie vín podľa segmentu', () => {
  assert.deepEqual(reportView(raw, 'all').months[0].wines.map((w) => [w.name, w.all, w.p, w.c]), [['Frankovka', 8, 0, 8], ['Rizling', 4, 3, 1]]);
  const p = reportView(raw, 'p').months[0].wines;
  assert.deepEqual(p.map((w) => [w.name, w.p, w.revenue]), [['Rizling', 3, 3300]]);
  assert.equal(reportView(raw, 'c').overall[0].revenue, 9600);
});

test('reportView: dlhé obdobie po mesiacoch', () => {
  const days = Array.from({ length: 70 }, (_, i) => ({ day: new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), orders: 1, bottles: 1, gross: 100, p_gross: 100, c_gross: 0 }));
  const v = reportView({ days, wines: [] });
  assert.equal(v.byMonth, true);
  assert.deepEqual(v.series.map((s) => [s.key, s.orders]), [['2027-03', 11], ['2027-02', 28], ['2027-01', 31]]);
});
