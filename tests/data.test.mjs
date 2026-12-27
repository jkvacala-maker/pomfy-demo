import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(`../app/data/${f}`, import.meta.url), 'utf8'));

test('snapshot has at least 15 paid wines', () => {
  const products = load('products.json');
  assert.ok(products.length >= 15);
  for (const p of products) {
    assert.ok(p.price > 0, p.slug);
    assert.ok(['biele', 'cervene', 'ruzove', 'sumive'].includes(p.category), p.slug + ' ' + p.category);
    assert.ok(p.image.startsWith('https://'), p.slug);
    assert.ok(!/&#\d+;|<\w/.test(p.name + p.summary), p.slug);
  }
});

test('every wine has valid taste attributes', () => {
  const products = load('products.json');
  const taste = load('taste.json');
  const occ = ['aperitiv', 'vecera', 'oslava', 'darcek', 'len-tak'];
  const foods = ['ryba', 'hydina', 'maso', 'syry', 'zelenina', 'dezert'];
  for (const p of products) {
    const t = taste[p.slug];
    assert.ok(t, 'missing taste for ' + p.slug);
    assert.ok(['white', 'red', 'rose', 'sparkling'].includes(t.color), p.slug);
    assert.ok(['dry', 'offdry', 'semisweet'].includes(t.sweetness), p.slug);
    assert.ok([1, 2, 3].includes(t.body), p.slug);
    assert.ok(t.occasions.length && t.occasions.every((o) => occ.includes(o)), p.slug);
    assert.ok(t.foods.length && t.foods.every((f) => foods.includes(f)), p.slug);
    assert.ok(t.note.length > 10, p.slug);
  }
});
