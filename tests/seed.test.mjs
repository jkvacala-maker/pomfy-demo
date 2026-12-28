import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seedSql, sqlText } from '../tools/seed_sql.mjs';

const csv = (id, sheet) => readFileSync(new URL(`../app/wineries/${id}/${sheet}.csv`, import.meta.url), 'utf8');
const sheets = (id) => ({ vina: csv(id, 'Vina'), rozvoz: csv(id, 'Rozvoz'), odber: csv(id, 'Odber'), nastavenia: csv(id, 'Nastavenia') });
const count = (s, re) => (s.match(re) || []).length;

test('sqlText escapes quotes and keeps dollars and backslashes', () => {
  assert.equal(sqlText("Vínko 'Pod Lipou' $1 \\n"), "'Vínko ''Pod Lipou'' $1 \\n'");
  assert.equal(sqlText(null), "''");
});

test('seed inserts each winery with its wines, regions and pickup hours, never overwriting', () => {
  const sql = seedSql([{ id: 'pomfy', sheets: sheets('pomfy') }, { id: 'nova-hora', sheets: sheets('nova-hora') }]);
  assert.equal(count(sql, /insert into wineries /g), 2);
  assert.match(sql, /'pomfy', 'Vinárstvo Martin Pomfy', 'Pomfy'/);
  assert.equal(count(sql, /-- wine pomfy\//g), 15);
  assert.equal(count(sql, /-- wine nova-hora\//g), 4);
  assert.equal(count(sql, /-- region pomfy\//g), 5);
  assert.equal(count(sql, /-- pickup pomfy\//g), 6);
  assert.match(sql, /\(6, '09:00', '12:00'\)/);
  assert.equal(count(sql, /on conflict/g), count(sql, /on conflict [^;]* do nothing/g), 'seed nikdy neprepíše údaje vinárstva');
});

test('seed refuses a sheet with errors', () => {
  assert.throws(() => seedSql([{ id: 'zle', sheets: { vina: 'ID,Názov\n', rozvoz: '', odber: '', nastavenia: '' } }]), /zle/);
});
