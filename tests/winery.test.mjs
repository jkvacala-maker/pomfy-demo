import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWinery, sheetUrl, extractSheetId, pickWineryId } from '../app/js/winery.js';

const local = (url) => readFileSync(new URL(`../app/${url}`, import.meta.url), 'utf8');
const bundledFetch = async (url) => {
  if (url.startsWith('https://')) throw new Error('offline');
  return local(url);
};

test('sheet URL and ID extraction', () => {
  assert.equal(sheetUrl('ABC', 'Vina'), 'https://docs.google.com/spreadsheets/d/ABC/gviz/tq?tqx=out:csv&sheet=Vina');
  const id = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.equal(extractSheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`), id);
  assert.equal(extractSheetId(` ${id} `), id);
  assert.equal(extractSheetId('nonsense'), '');
});

test('winery id from URL, then stored, then default', () => {
  const ids = ['pomfy', 'nova-hora'];
  assert.equal(pickWineryId('?vinarstvo=nova-hora', 'pomfy', ids), 'nova-hora');
  assert.equal(pickWineryId('', 'nova-hora', ids), 'nova-hora');
  assert.equal(pickWineryId('?vinarstvo=xx', null, ids), 'pomfy');
});

test('no sheet → bundled data', async () => {
  const w = await loadWinery('pomfy', { fetchText: bundledFetch });
  assert.equal(w.source, 'bundled');
  assert.equal(w.wines.length, 15);
  assert.equal(w.error, undefined);
});

test('sheet unreachable → bundled data with a readable error', async () => {
  const w = await loadWinery('pomfy', { fetchText: bundledFetch, sheetId: 'X'.repeat(30) });
  assert.equal(w.source, 'bundled');
  assert.match(w.error, /tabuľk/i);
});

test('sheet not shared (Google returns HTML login page) → bundled with hint', async () => {
  const fetchText = async (url) => (url.startsWith('https://') ? '<!DOCTYPE html><html>Sign in</html>' : local(url));
  const w = await loadWinery('pomfy', { fetchText, sheetId: 'X'.repeat(30) });
  assert.equal(w.source, 'bundled');
  assert.match(w.error, /zdieľ/i);
});

test('sheet available → sheet data, row errors kept', async () => {
  const sheets = {
    Vina: 'ID,Názov,Farba,Sladkosť,Telo,Cena\nx,Nové víno,biele,suché,ľahké,"12,50"\ny,Zlé,zelené,suché,ľahké,9\n',
    Rozvoz: 'Región,Názov,Dni\nba,Bratislava,ut\n',
    Odber: 'Deň,Od,Do\nso,9:00,12:00\n',
    Nastavenia: 'Kľúč,Hodnota\nnazov,Testovacie vinárstvo\n',
  };
  const fetchText = async (url) => sheets[new URL(url).searchParams.get('sheet')];
  const w = await loadWinery('pomfy', { fetchText, sheetId: 'X'.repeat(30) });
  assert.equal(w.source, 'sheet');
  assert.equal(w.wines.length, 1);
  assert.equal(w.wines[0].price, 1250);
  assert.equal(w.settings.name, 'Testovacie vinárstvo');
  assert.equal(w.errors.length, 1);
});

test('sheet with no valid wine → bundled', async () => {
  const fetchText = async (url) => (url.startsWith('https://') ? 'ID,Názov\n' : local(url));
  const w = await loadWinery('pomfy', { fetchText, sheetId: 'X'.repeat(30) });
  assert.equal(w.source, 'bundled');
  assert.match(w.error, /žiadne platné víno/);
});
