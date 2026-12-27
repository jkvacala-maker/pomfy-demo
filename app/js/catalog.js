// Dáta vinárstva z tabuľky (Google Sheets CSV alebo zabudované CSV) → interné tvary appky.
// Bez DOM: prenesie sa aj do natívnej appky.

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export const keyOf = (h) => String(h).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function toRecords(rows) {
  if (!rows.length) return [];
  const keys = rows[0].map(keyOf);
  const out = [];
  rows.slice(1).forEach((r, i) => {
    if (!r.some((v) => String(v).trim())) return;
    const rec = {};
    keys.forEach((k, j) => { if (k) rec[k] = String(r[j] ?? '').trim(); });
    Object.defineProperty(rec, '_row', { value: i + 2, enumerable: false });
    out.push(rec);
  });
  return out;
}

export function parsePrice(s) {
  const t = String(s ?? '').replace(/€/g, '').replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

const norm = (s) => keyOf(s).replace(/_/g, ' ');
const COLORS = { biele: 'white', biela: 'white', biely: 'white', cervene: 'red', cervena: 'red', cerveny: 'red', ruzove: 'rose', ruzova: 'rose', rose: 'rose', perlive: 'sparkling', sumive: 'sparkling', frizzante: 'sparkling' };
const CATEGORY = { white: 'biele', red: 'cervene', rose: 'ruzove', sparkling: 'sumive' };
const SWEET = { suche: 'dry', polosuche: 'offdry', polosladke: 'semisweet', sladke: 'semisweet' };
const BODY = { lahke: 1, stredne: 2, plne: 3, 1: 1, 2: 2, 3: 3 };
const FOODS = { ryba: 'ryba', ryby: 'ryba', hydina: 'hydina', maso: 'maso', syry: 'syry', syr: 'syry', zelenina: 'zelenina', salat: 'zelenina', dezert: 'dezert' };
const OCCASIONS = { aperitiv: 'aperitiv', vecera: 'vecera', oslava: 'oslava', darcek: 'darcek', 'len tak': 'len-tak' };
const dayOf = (s) => {
  const raw = String(s).trim().toLowerCase();
  if (raw.startsWith('št') || raw.startsWith('stv') || raw.startsWith('štv')) return 4;
  const k = norm(raw).slice(0, 2);
  return { ne: 0, po: 1, ut: 2, st: 3, pi: 5, so: 6 }[k];
};
const list = (s) => String(s ?? '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
const yes = (s) => !['nie', 'no', '0', 'false'].includes(norm(s ?? ''));
const slugify = (s) => keyOf(s).replace(/_/g, '-');

function parseWindows(s) {
  return list(String(s ?? '').replace(/;/g, ',')).map((w) => {
    const m = w.match(/^(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})$/);
    return m ? `${Number(m[1])}:${m[2]} – ${Number(m[3])}:${m[4]}` : null;
  });
}

function mapWines(records, errors) {
  const wines = [];
  const taste = {};
  for (const r of records) {
    const where = `Vína, riadok ${r._row}`;
    const bad = [];
    const name = r.nazov;
    const color = COLORS[norm(r.farba ?? '')];
    const sweetness = SWEET[norm(r.sladkost ?? '')];
    const body = BODY[norm(r.telo ?? '')];
    const price = parsePrice(r.cena);
    if (!name) bad.push('chýba názov');
    if (!color) bad.push(`neznáma farba „${r.farba ?? ''}" (biele, červené, ružové, perlivé)`);
    if (!sweetness) bad.push(`neznáma sladkosť „${r.sladkost ?? ''}" (suché, polosuché, polosladké)`);
    if (!body) bad.push(`neznáme telo „${r.telo ?? ''}" (ľahké, stredné, plné)`);
    if (price === null || price <= 0) bad.push(`chýba alebo zlá cena „${r.cena ?? ''}"`);
    const foods = list(r.k_jedlu).map((f) => FOODS[norm(f)]);
    const occasions = list(r.prilezitost).map((o) => OCCASIONS[norm(o)]);
    if (foods.includes(undefined)) bad.push(`neznáme jedlo v „${r.k_jedlu}" (ryba, hydina, mäso, syry, zelenina, dezert)`);
    if (occasions.includes(undefined)) bad.push(`neznáma príležitosť v „${r.prilezitost}" (aperitív, večera, oslava, darček, len tak)`);
    if (bad.length) { errors.push(`${where}: ${bad.join('; ')}`); continue; }
    if (!yes(r.aktivne)) continue;
    const id = r.id || slugify(name);
    const stockRaw = String(r.sklad ?? '').replace(/\s+/g, '');
    const stock = stockRaw === '' ? null : Number.parseInt(stockRaw, 10);
    const regular = parsePrice(r.povodna_cena);
    wines.push({
      id,
      slug: slugify(id),
      name,
      price,
      regularPrice: regular && regular > price ? regular : price,
      image: r.fotka || '',
      permalink: r.odkaz || '',
      category: CATEGORY[color],
      summary: r.kratky_popis || '',
      description: r.popis || r.kratky_popis || '',
      inStock: stock === null || Number.isNaN(stock) ? true : stock > 0,
      stock: Number.isNaN(stock) ? null : stock,
    });
    taste[slugify(id)] = {
      color, sweetness, body,
      occasions: occasions.length ? occasions : ['len-tak'],
      foods: foods.length ? foods : [],
      note: r.poznamka || r.kratky_popis || '',
    };
  }
  return { wines, taste };
}

function mapRegions(records, errors) {
  const out = [];
  for (const r of records) {
    const days = list(r.dni).map((d) => [d, dayOf(d)]);
    const badDays = days.filter(([, n]) => n === undefined).map(([d]) => d);
    const windows = r.okna ? parseWindows(r.okna) : null;
    const bad = [];
    if (!r.region && !r.nazov) bad.push('chýba názov regiónu');
    if (!days.length) bad.push('chýbajú dni rozvozu');
    if (badDays.length) bad.push(`neznámy deň „${badDays.join(', ')}" (po, ut, st, št, pi, so, ne)`);
    if (windows && windows.includes(null)) bad.push(`zlé časové okno „${r.okna}" (napr. 8:00-11:00; 13:00-16:00)`);
    if (bad.length) { errors.push(`Rozvoz, riadok ${r._row}: ${bad.join('; ')}`); continue; }
    out.push({ id: r.region || slugify(r.nazov), label: r.nazov || r.region, days: days.map(([, n]) => n), ...(windows ? { windows } : {}) });
  }
  return out;
}

function mapPickup(records, errors) {
  const out = [];
  for (const r of records) {
    const day = dayOf(r.den ?? '');
    const w = parseWindows(`${r.od}-${r.do}`)[0];
    if (day === undefined || !w) { errors.push(`Odber, riadok ${r._row}: zlý deň alebo čas „${r.den} ${r.od}-${r.do}"`); continue; }
    out.push({ day, label: w });
  }
  return out;
}

const pct = (s, d) => {
  const n = Number(String(s ?? '').replace('%', '').replace(',', '.').trim());
  return s === undefined || s === '' || Number.isNaN(n) ? d : n / 100;
};

function mapSettings(records) {
  const kv = Object.fromEntries(records.map((r) => [keyOf(r.kluc ?? ''), r.hodnota ?? '']));
  return {
    name: kv.nazov || 'Vinárstvo',
    shortName: kv.kratky_nazov || kv.nazov || 'Vinárstvo',
    about: kv.popis || '',
    address: kv.adresa || '',
    city: kv.mesto || '',
    phone: kv.telefon || '',
    email: kv.email || '',
    logo: kv.logo || '',
    colorMain: /^#[0-9a-f]{6}$/i.test(kv.farba_hlavna) ? kv.farba_hlavna : '#4a1626',
    colorAccent: /^#[0-9a-f]{6}$/i.test(kv.farba_akcent) ? kv.farba_akcent : '#b08d57',
    companyDiscount: pct(kv.firemna_zlava, 0.15),
    shipping: parsePrice(kv.doprava) ?? 490,
    freeFrom: parsePrice(kv.doprava_zadarmo_od) ?? 7000,
    cutoffHour: Number.parseInt(kv.uzavierka, 10) || 14,
    orderPrefix: (kv.predpona_objednavky || 'OBJ').toUpperCase().slice(0, 4),
  };
}

/** sheets: {vina, rozvoz, odber, nastavenia} ako CSV text */
export function mapWinery(sheets) {
  const errors = [];
  const rec = (k) => toRecords(parseCSV(sheets[k] || ''));
  const { wines, taste } = mapWines(rec('vina'), errors);
  const regions = mapRegions(rec('rozvoz'), errors);
  const pickup = mapPickup(rec('odber'), errors);
  const settings = mapSettings(rec('nastavenia'));
  if (!wines.length) errors.push('Vína: tabuľka neobsahuje žiadne platné víno.');
  return { wines, taste, regions, pickup, settings, errors };
}
