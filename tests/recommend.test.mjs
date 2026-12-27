import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recommend, QUESTIONS } from '../app/js/recommend.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../app/data/${f}`, import.meta.url), 'utf8'));
const wines = load('products.json');
const taste = load('taste.json');

test('four questions, each with options', () => {
  assert.deepEqual(QUESTIONS.map((q) => q.id), ['color', 'sweetness', 'body', 'pairing']);
  for (const q of QUESTIONS) assert.ok(q.options.length >= 3);
});

test('red dry full with meat → top pick is a full dry red', () => {
  const [top] = recommend(wines, taste, { color: 'red', sweetness: 'dry', body: 3, pairing: 'maso' });
  const t = taste[top.wine.slug];
  assert.equal(t.color, 'red');
  assert.equal(t.sweetness, 'dry');
  assert.equal(t.body, 3);
});

test('impossible combo (red + semisweet) still returns 3 scored wines', () => {
  const r = recommend(wines, taste, { color: 'red', sweetness: 'semisweet', body: 1, pairing: 'dezert' });
  assert.equal(r.length, 3);
  for (const x of r) assert.ok(x.score > 0);
});

test('surprise me returns 3 distinct wines', () => {
  const r = recommend(wines, taste, { color: 'any', sweetness: 'dry', body: 2, pairing: 'any' });
  assert.equal(new Set(r.map((x) => x.wine.slug)).size, 3);
});

test('color match always comes with reasons', () => {
  const r = recommend(wines, taste, { color: 'white', sweetness: 'offdry', body: 2, pairing: 'hydina' });
  for (const x of r) if (taste[x.wine.slug].color === 'white') assert.ok(x.reasons.length > 0);
});

test('out-of-stock wines are never recommended', () => {
  for (const color of ['white', 'red', 'rose', 'sparkling', 'any'])
    for (const body of [1, 2, 3]) {
      const r = recommend(wines, taste, { color, sweetness: 'dry', body, pairing: 'darcek' });
      assert.ok(r.every((x) => x.wine.inStock), color + body);
    }
});
