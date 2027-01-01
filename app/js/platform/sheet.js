// Import vín z Excelu (.xlsx) alebo CSV bez knižníc: rozbalenie xlsx (DecompressionStream), čítanie prvého hárku,
// mapovanie stĺpcov podľa hlavičky a kontrola riadkov pred importom.

export const COLUMNS = [
  ['nazov', 'Názov vína', true, 'Frankovka modrá 2024 suché 0,75 l'],
  ['druh', 'biele / cervene / ruzove / sumive', false, 'cervene'],
  ['cena', 'Cena s DPH v € za fľašu', true, '9,90'],
  ['povodna_cena', 'Pôvodná cena (ak je víno v akcii)', false, ''],
  ['popis', 'Krátky popis', false, 'Ovocné, s tónmi višne'],
  ['foto', 'Odkaz na fotku (https://…)', false, ''],
  ['v_ponuke', 'ano / nie', false, 'ano'],
  ['sklad', 'Počet fliaš na sklade (inventúra)', false, '48'],
];

const plain = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const ALIASES = {
  nazov: ['nazov', 'nazov_vina', 'vino', 'name', 'produkt'],
  druh: ['druh', 'kategoria', 'typ', 'farba', 'category'],
  cena: ['cena', 'cena_s_dph', 'price', 'predajna_cena'],
  povodna_cena: ['povodna_cena', 'cena_pred_zlavou', 'regular_price', 'bezna_cena'],
  popis: ['popis', 'kratky_popis', 'summary', 'description'],
  foto: ['foto', 'fotka', 'obrazok', 'image', 'foto_url'],
  v_ponuke: ['v_ponuke', 'aktivne', 'ponuka', 'active', 'predaj'],
  sklad: ['sklad', 'pocet', 'stav_skladu', 'kusy', 'ks', 'stock', 'flase'],
};
const CATS = { biele: 'biele', biela: 'biele', white: 'biele', cervene: 'cervene', cervena: 'cervene', red: 'cervene', ruzove: 'ruzove', ruzova: 'ruzove', rose: 'ruzove', sumive: 'sumive', sumiva: 'sumive', perlive: 'sumive', sekt: 'sumive', sparkling: 'sumive' };

/** CSV s ; alebo , (Excel v slovenčine ukladá so ;), úvodzovky podľa RFC 4180. */
export function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

/** Text súboru: UTF-8, a ak obsahuje neplatné znaky, Windows-1250 (staršie „CSV“ z Excelu). */
export function decodeText(bytes) {
  const utf = new TextDecoder('utf-8').decode(bytes);
  if (!utf.includes('\uFFFD')) return utf;
  try { return new TextDecoder('windows-1250').decode(bytes); } catch { return utf; }
}

/** Rozbalí zip (xlsx) → Map(názov → Uint8Array). */
export async function unzip(buffer) {
  const b = new Uint8Array(buffer);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Súbor nie je platný Excel (.xlsx).');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = b.subarray(start, start + size);
    if (method === 0) out.set(name, data);
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out.set(name, new Uint8Array(await new Response(stream).arrayBuffer()));
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const xmlText = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const colIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** Prvý hárok xlsx → riadky (pole polí textov). */
export async function parseXlsx(buffer) {
  const files = await unzip(buffer);
  const read = (n) => (files.has(n) ? new TextDecoder().decode(files.get(n)) : '');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, '')));
  const sheetName = [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))[0];
  if (!sheetName) throw new Error('V súbore sa nenašiel žiadny hárok.');
  const rows = [];
  for (const rm of read(sheetName).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
      const t = (attrs.match(/\bt="(\w+)"/) || [])[1];
      const inner = cm[2] || '';
      const raw = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = '';
      if (t === 's') val = shared[Number(raw)] ?? '';
      else if (t === 'inlineStr') val = xmlText((inner.match(/<is>([\s\S]*?)<\/is>/) || [])[1] || '');
      else if (raw !== undefined) val = xmlText(raw);
      row[ref ? colIndex(ref) : row.length] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

/** Súbor (File / ArrayBuffer + meno) → riadky. */
export async function readRows(buffer, fileName) {
  if (/\.xlsx$/i.test(fileName)) return parseXlsx(buffer);
  if (/\.xls$/i.test(fileName)) throw new Error('Starý formát .xls nepodporujeme. V Exceli ho uložte ako .xlsx alebo CSV.');
  return parseCsv(decodeText(new Uint8Array(buffer)));
}

const money = (v) => {
  const s = String(v ?? '').replace(/\s|€/g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};
const yes = (v) => !/^(nie|no|0|false|n)$/i.test(String(v ?? '').trim());

/**
 * Riadky → vína na import. Prvý riadok je hlavička. Existujúce víno sa spáruje podľa názvu (bez diakritiky a veľkosti písmen).
 * Vracia { items: [{ row, name, ..., existingId }], errors: ['Riadok 3: …'], columns: [rozpoznané stĺpce] }.
 */
export function rowsToWines(rows, existing = []) {
  if (!rows.length) return { items: [], errors: ['Súbor je prázdny.'], columns: [] };
  const head = rows[0].map(plain);
  const idx = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) idx[key] = i;
  }
  const errors = [];
  if (idx.nazov === undefined) errors.push('Chýba stĺpec „nazov“ (názov vína).');
  if (idx.cena === undefined) errors.push('Chýba stĺpec „cena“ (cena s DPH).');
  if (errors.length) return { items: [], errors, columns: Object.keys(idx) };
  const byName = new Map(existing.map((w) => [plain(w.name), w]));
  const seen = new Set();
  const items = [];
  rows.slice(1).forEach((r, n) => {
    const line = n + 2;
    const get = (k) => (idx[k] === undefined ? undefined : String(r[idx[k]] ?? '').trim());
    const name = get('nazov');
    if (!name) { errors.push(`Riadok ${line}: chýba názov.`); return; }
    if (seen.has(plain(name))) { errors.push(`Riadok ${line}: „${name}“ je v súbore dvakrát.`); return; }
    seen.add(plain(name));
    const price = money(get('cena'));
    if (!(price > 0)) { errors.push(`Riadok ${line}: „${name}“ nemá platnú cenu.`); return; }
    const regular = money(get('povodna_cena'));
    if (Number.isNaN(regular)) { errors.push(`Riadok ${line}: „${name}“ má neplatnú pôvodnú cenu.`); return; }
    const catRaw = get('druh');
    const category = catRaw === undefined || catRaw === '' ? null : CATS[plain(catRaw)];
    if (category === undefined) { errors.push(`Riadok ${line}: druh „${catRaw}“ nepoznáme (biele, cervene, ruzove, sumive).`); return; }
    const stockRaw = get('sklad');
    const stock = stockRaw === undefined || stockRaw === '' ? null : Number(stockRaw.replace(',', '.'));
    if (stock !== null && !(Number.isInteger(stock) && stock >= 0)) { errors.push(`Riadok ${line}: „${name}“ má neplatný počet na sklade.`); return; }
    const ex = byName.get(plain(name));
    items.push({
      row: line, name, price, regular: regular && regular > price ? regular : null, category,
      summary: get('popis'), image: get('foto'), active: idx.v_ponuke === undefined ? null : yes(get('v_ponuke')), stock,
      existingId: ex?.id || null,
    });
  });
  return { items, errors, columns: Object.keys(idx) };
}

/** CSV na stiahnutie: hlavička + aktuálne vína (alebo vzorový riadok). Oddeľovač ; a BOM, aby ho Excel otvoril správne. */
export function templateCsv(wines = []) {
  const cell = (x) => { const s = String(x ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const eur = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  const rows = wines.length
    ? wines.map((w) => [w.name, w.category, eur(w.price), eur(w.regular_price), w.summary, w.image, w.active === false ? 'nie' : 'ano', w.stock ?? ''])
    : [COLUMNS.map((c) => c[3])];
  return `\uFEFF${[COLUMNS.map((c) => c[0]), ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}
