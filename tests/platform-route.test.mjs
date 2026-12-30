import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../app/js/platform/route.js';

const P = {
  vinosady: { lat: 48.311, lon: 17.287 },
  pezinok: { lat: 48.289, lon: 17.266 },
  bratislava: { lat: 48.148, lon: 17.107 },
  senec: { lat: 48.219, lon: 17.400 },
  trnava: { lat: 48.377, lon: 17.588 },
};

test('haversine: Bratislava – Trnava is about 45 km as the crow flies', () => {
  const d = R.haversine(P.bratislava, P.trnava);
  assert.ok(d > 40 && d < 50, String(d));
});

test('stopsFromOrders merges orders with the same address', () => {
  const o = (id, address, city) => ({ id, fulfilment: { address, city } });
  const s = R.stopsFromOrders([o('a', 'Hlavná 1', 'Senec'), o('b', ' hlavná 1 ', 'senec'), o('c', 'Dlhá 2', 'Pezinok')]);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0].orders.map((x) => x.id), ['a', 'b']);
});

test('optimizeOrder finds the short round trip and never beats brute force', () => {
  const stops = [P.trnava, P.bratislava, P.pezinok, P.senec];
  const ord = R.optimizeOrder(P.vinosady, stops, true);
  assert.deepEqual([...ord].sort(), [0, 1, 2, 3]);
  const len = (o) => R.pathLength([P.vinosady, ...o.map((i) => stops[i])], true);
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  const best = Math.min(...perms([0, 1, 2, 3]).map(len));
  assert.ok(Math.abs(len(ord) - best) < 1e-6, `${len(ord)} vs ${best}`);
  // Prvá zastávka je najbližšia k vinárstvu (Pezinok), nie Trnava.
  assert.equal(stops[ord[0]], P.pezinok);
});

test('googleLinks splits long routes into legs of 9 waypoints that chain', () => {
  const stops = Array.from({ length: 12 }, (_, i) => `Ulica ${i + 1}, Mesto`);
  const links = R.googleLinks('Vinárstvo, Vinosady', stops, 'Vinárstvo, Vinosady');
  assert.equal(links.length, 2);
  assert.match(links[0], /origin=Vin%C3%A1rstvo%2C%20Vinosady/);
  assert.match(links[0], /destination=Ulica%2010%2C%20Mesto/);
  assert.equal(decodeURIComponent(links[0].split('waypoints=')[1]).split('|').length, 9);
  assert.match(links[1], /origin=Ulica%2010%2C%20Mesto/);
  assert.match(links[1], /destination=Vin%C3%A1rstvo/);
  assert.equal(R.googleLinks('A', ['B']).length, 1);
  assert.ok(!R.googleLinks('A', ['B'])[0].includes('waypoints'));
});

test('appleLink chains stops with to:', () => {
  const u = R.appleLink('Štart', ['A 1', 'B 2'], 'Štart');
  assert.match(u, /saddr=%C5%A0tart/);
  assert.match(u, /daddr=A%201\+to:B%202\+to:%C5%A0tart/);
});

test('geocode tries the full address, falls back to the town and caches', async () => {
  const asked = [];
  const fetch = async (url) => {
    const text = decodeURIComponent(url.split('q=')[1]);
    asked.push(text);
    return { ok: true, json: async () => (text === 'Senec' ? [{ lat: '48.2', lon: '17.4' }] : []) };
  };
  const cache = new Map();
  const a = await R.geocode('Neexistujúca 99, Senec', { fetch, cache, city: 'Senec' });
  assert.deepEqual(a, { lat: 48.2, lon: 17.4, approx: true });
  await R.geocode('Neexistujúca 99, Senec', { fetch, cache, city: 'Senec' });
  assert.equal(asked.length, 2, 'druhý raz z cache');
});
