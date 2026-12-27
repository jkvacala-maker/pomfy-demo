// Firemná objednávka: ceny bez DPH, počty po kartónoch, predvyplnenie z poslednej objednávky.
import { unitPrice, VAT_RATE } from './shop.js';

export const CARTON = 6;
export const MAX_QTY = 600;

const withoutVat = (gross) => Math.round((gross * 100) / (100 + VAT_RATE));

export const netPrice = (wine, account) => withoutVat(unitPrice(wine, account));

export function clampQty(v) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_QTY);
}

export function step(qty, dir) {
  const q = clampQty(qty);
  const next = dir > 0 ? (Math.floor(q / CARTON) + 1) * CARTON : (Math.ceil(q / CARTON) - 1) * CARTON;
  return clampQty(Math.max(0, next));
}

export function prefill(lastOrder, wines) {
  const out = {};
  if (!lastOrder?.items) return out;
  for (const [id, qty] of Object.entries(lastOrder.items)) {
    const w = wines.find((x) => String(x.id) === String(id));
    if (w && w.inStock !== false && clampQty(qty) > 0) out[id] = clampQty(qty);
  }
  return out;
}

export function orderTotals(items, wines, account) {
  const lines = [];
  for (const [id, raw] of Object.entries(items || {})) {
    const wine = wines.find((x) => String(x.id) === String(id));
    const qty = clampQty(raw);
    if (!wine || wine.inStock === false || qty === 0) continue;
    const gross = unitPrice(wine, account);
    lines.push({ wine, qty, unitNet: withoutVat(gross), gross: gross * qty });
  }
  const gross = lines.reduce((s, l) => s + l.gross, 0);
  const net = withoutVat(gross);
  return { lines, bottles: lines.reduce((s, l) => s + l.qty, 0), net, vat: gross - net, gross };
}

export function servingTemp(t) {
  if (t.color === 'sparkling') return '6 – 8 °C';
  if (t.color === 'rose') return '8 – 10 °C';
  if (t.color === 'white') return t.body >= 3 ? '10 – 12 °C' : '8 – 10 °C';
  return t.body >= 3 ? '16 – 18 °C' : '14 – 16 °C';
}

// Ukážková firma, aby sa v deme nemuselo registrovať. Údaje sú fiktívne.
export const DEMO_COMPANY = Object.freeze({
  type: 'company',
  demo: true,
  name: 'Martin Pomfy',
  email: 'demo@example.sk',
  companyName: 'Pomfy Demo s.r.o.',
  ico: '12345678',
  dic: '2020123456',
  icDph: 'SK2020123456',
  address: 'Pezinská 7',
  city: 'Vinosady',
  region: 'male-karpaty',
});

const DEMO_ITEMS = [
  ['rizling-rynsky-2025-polosuche-075l', 12],
  ['sauvignon-blanc-2026-suche-075l', 12],
  ['pinot-noir-2022-selection-suche-075l', 6],
  ['dom-pomfygnon-frizzante-blanc-2026-polosuche-075l', 6],
];

/** Doručená objednávka z poslednej stredy aspoň 7 dní dozadu (rozvozový deň Malých Karpát). */
export function demoOrder(wines, now) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  while (d.getDay() !== 3) d.setDate(d.getDate() - 1);
  const items = {};
  for (const [slug, qty] of DEMO_ITEMS) {
    const w = wines.find((x) => x.slug === slug && x.inStock !== false);
    if (w) items[w.id] = qty;
  }
  for (const w of wines) {
    if (Object.keys(items).length >= 3) break;
    if (w.inStock !== false && !items[w.id]) items[w.id] = CARTON;
  }
  const t = orderTotals(items, wines, DEMO_COMPANY);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    id: 'PMF-DEMO0001',
    items,
    slot: { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, window: '8:00 – 11:00' },
    createdAt: new Date(d.getFullYear(), d.getMonth(), d.getDate() - 2, 10).toISOString(),
    bottles: t.bottles,
    gross: t.gross,
    net: t.net,
  };
}
