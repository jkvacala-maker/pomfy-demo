import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixturesSql, expectedTotals, CASES } from '../tools/price_fixtures.mjs';

test('generated pricing test for the database is up to date', () => {
  const current = readFileSync(new URL('../supabase/tests/041_pricing.test.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(current, fixturesSql(), 'spusti: node tools/price_fixtures.mjs > supabase/tests/041_pricing.test.sql');
});

test('fixtures cover shipping, discounts and the winery standard', () => {
  const byName = Object.fromEntries(CASES.map((c) => [c.name, expectedTotals(c)]));
  assert.equal(byName['osoba kuriér pod hranicou'].shipping, 490);
  assert.equal(byName['osoba kuriér nad hranicou'].shipping, 0);
  assert.equal(byName['osoba 30 % stiahne pod hranicu'].shipping, 490);
  assert.equal(byName['firma štandard vinárstva 10 %'].discountRate, 0.1);
  assert.equal(byName['firma individuálne 0 % prebije štandard 10 %'].discount, 0);
});
