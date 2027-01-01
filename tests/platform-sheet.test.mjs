import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, decodeText, parseXlsx, readRows, rowsToWines, templateCsv } from '../app/js/platform/sheet.js';

test('parseCsv: bodkočiarka, úvodzovky, BOM, prázdne riadky', () => {
  const rows = parseCsv('\uFEFFnazov;cena\r\n"Rizling; suché";"9,90"\r\n\r\n"Víno ""X""";5\n');
  assert.deepEqual(rows, [['nazov', 'cena'], ['Rizling; suché', '9,90'], ['Víno "X"', '5']]);
  assert.deepEqual(parseCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('decodeText: Windows-1250 z Excelu', () => {
  const bytes = new Uint8Array([0x9e, 0x6c, 0x74, 0xe9]); // „žlté“ v cp1250
  assert.equal(decodeText(bytes), 'žlté');
  assert.equal(decodeText(new TextEncoder().encode('čerstvé')), 'čerstvé');
});

test('rowsToWines: mapovanie stĺpcov, existujúce víno, chyby', () => {
  const rows = [
    ['Názov', 'Farba', 'Cena', 'Pôvodná cena', 'Sklad', 'Aktívne'],
    ['Rizling vlašský 2024', 'biele', '9,90', '11,50', '24', 'áno'],
    ['Frankovka', 'červené', '12', '', '', 'nie'],
    ['', 'biele', '5', '', '', ''],
    ['Bez ceny', 'biele', '', '', '', ''],
    ['Zlý druh', 'oranžové', '5', '', '', ''],
    ['rizling VLASSKY 2024', 'biele', '9', '', '', ''],
  ];
  const r = rowsToWines(rows, [{ id: 'w1', name: 'Frankovka' }]);
  assert.deepEqual(r.items.map((x) => [x.name, x.category, x.price, x.regular, x.stock, x.active, x.existingId]), [
    ['Rizling vlašský 2024', 'biele', 990, 1150, 24, true, null],
    ['Frankovka', 'cervene', 1200, null, null, false, 'w1'],
  ]);
  assert.equal(r.errors.length, 4);
  assert.match(r.errors.join('|'), /Riadok 4: chýba názov/);
  assert.match(r.errors.join('|'), /dvakrát/);
  assert.deepEqual(rowsToWines([['x', 'y'], ['a', 'b']], []).errors.length, 2);
});

test('templateCsv: hlavička a aktuálne vína, späť cez parseCsv', () => {
  const csv = templateCsv([{ name: 'Rizling; suché', category: 'biele', price: 990, regular_price: null, summary: '', image: '', active: true, stock: 12 }]);
  assert.ok(csv.startsWith('\uFEFFnazov;druh;cena'));
  const back = rowsToWines(parseCsv(csv), []);
  assert.deepEqual(back.errors, []);
  assert.deepEqual([back.items[0].name, back.items[0].price, back.items[0].stock], ['Rizling; suché', 990, 12]);
  assert.match(templateCsv([]), /Frankovka/);
});

test('parseXlsx: tabuľka vinárstva z Excelu', async () => {
  const rows = await readRows(readFileSync(new URL('../app/templates/pomfy-tabulka.xlsx', import.meta.url)), 'pomfy-tabulka.xlsx');
  assert.equal(rows[0][1], 'Názov');
  const r = rowsToWines(rows, []);
  assert.deepEqual(r.errors, []);
  assert.equal(r.items.length, rows.length - 1);
  assert.ok(r.items.every((x) => x.price > 0 && ['biele', 'cervene', 'ruzove', 'sumive', null].includes(x.category)));
  await assert.rejects(parseXlsx(new Uint8Array([1, 2, 3])), /platný Excel/);
  await assert.rejects(readRows(new Uint8Array(), 'stare.xls'), /\.xls/);
});
