import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadBundled } from './helpers.mjs';

const index = JSON.parse(readFileSync(new URL('../app/wineries/index.json', import.meta.url), 'utf8'));

for (const { id } of index) {
  test(`${id}: bundled data is complete and valid`, () => {
    const w = loadBundled(id);
    assert.deepEqual(w.errors, []);
    assert.ok(w.wines.length >= 4);
    assert.ok(w.regions.length >= 1 && w.pickup.length >= 1);
    for (const p of w.wines) {
      assert.ok(p.price > 0, p.slug);
      assert.ok(w.taste[p.slug], 'missing taste for ' + p.slug);
      assert.ok(w.taste[p.slug].foods.length, p.slug);
      assert.ok(!/&#\d+;|<\w/.test(p.name + p.summary), p.slug);
    }
  });
}
