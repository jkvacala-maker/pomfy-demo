import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCSV, toRecords, parsePrice, mapWinery } from '../app/js/catalog.js';

const csv = (id, sheet) => readFileSync(new URL(`../app/wineries/${id}/${sheet}.csv`, import.meta.url), 'utf8');
const bundled = (id) => mapWinery({ vina: csv(id, 'Vina'), rozvoz: csv(id, 'Rozvoz'), odber: csv(id, 'Odber'), nastavenia: csv(id, 'Nastavenia') });

test('parseCSV handles quotes, commas, newlines, CRLF and BOM', () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n"x, y","he said ""hi"""\r\n"multi\nline",2\n'), [['a', 'b'], ['x, y', 'he said "hi"'], ['multi\nline', '2']]);
});

test('toRecords normalises headers and drops empty rows and gviz trailing columns', () => {
  const rows = parseCSV('"Názov","Krátky popis","",""\n"Rizling","svieže","",""\n"","","",""\n');
  assert.deepEqual(toRecords(rows), [{ nazov: 'Rizling', kratky_popis: 'svieže' }]);
});

test('parsePrice', () => {
  assert.equal(parsePrice('11,05'), 1105);
  assert.equal(parsePrice('11.05'), 1105);
  assert.equal(parsePrice(' 9,5 € '), 950);
  assert.equal(parsePrice('1 234,00'), 123400);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice('zadarmo'), null);
});

test('Pomfy bundled sheet matches the e-shop snapshot', () => {
  const w = bundled('pomfy');
  assert.deepEqual(w.errors, []);
  assert.equal(w.wines.length, 15);
  const r = w.wines.find((x) => x.id === 'rizling-rynsky-2025-polosuche-075l');
  assert.equal(r.price, 1106);
  assert.equal(r.category, 'biele');
  assert.ok(r.image.startsWith('https://www.pomfy.sk/'));
  assert.deepEqual(w.taste[r.slug], { color: 'white', sweetness: 'offdry', body: 2, occasions: ['len-tak', 'vecera', 'aperitiv'], foods: ['hydina', 'ryba', 'zelenina'], note: w.taste[r.slug].note });
  assert.equal(w.wines.find((x) => x.id === 'spolocny-rizling-2024').inStock, false);
  assert.equal(w.settings.name, 'Vinárstvo Martin Pomfy');
  assert.equal(w.settings.companyDiscount, 0.15);
  assert.equal(w.settings.freeFrom, 7000);
  assert.ok(w.regions.find((x) => x.id === 'bratislava').days.includes(2));
  assert.ok(w.pickup.find((x) => x.day === 6));
});

test('second winery loads without errors', () => {
  const w = bundled('nova-hora');
  assert.deepEqual(w.errors, []);
  assert.equal(w.wines.length, 4);
  assert.ok(w.wines.every((x) => w.taste[x.slug]));
});

test('row errors are reported in winemaker language', () => {
  const w = mapWinery({
    vina: 'ID,Názov,Farba,Sladkosť,Telo,Cena\nok,Dobré,biele,suché,ľahké,9\nzle,Zlé,zelené,suché,ľahké,9\nbez,Bez ceny,červené,suché,plné,\n',
    rozvoz: 'Región,Názov,Dni\nba,Bratislava,"ut, xx"\n', odber: '', nastavenia: '',
  });
  assert.equal(w.wines.length, 1);
  assert.ok(w.errors.some((e) => e.includes('Vína, riadok 3') && e.includes('zelené')));
  assert.ok(w.errors.some((e) => e.includes('Vína, riadok 4') && e.toLowerCase().includes('cena')));
  assert.ok(w.errors.some((e) => e.includes('Rozvoz, riadok 2') && e.includes('xx')));
});

test('inactive wines are hidden, stock 0 means sold out', () => {
  const w = mapWinery({ vina: 'ID,Názov,Farba,Sladkosť,Telo,Cena,Sklad,Aktívne\na,A,biele,suché,ľahké,9,0,áno\nb,B,biele,suché,ľahké,9,,nie\n', rozvoz: '', odber: '', nastavenia: '' });
  assert.equal(w.wines.length, 1);
  assert.equal(w.wines[0].inStock, false);
});
