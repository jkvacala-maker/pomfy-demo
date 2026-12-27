// Firemná objednávka: ceny bez DPH, počty po kartónoch, predvyplnenie z poslednej objednávky.
import { discountRate, unitPrice, VAT_RATE } from './shop.js';

export const CARTON = 6;
export const MAX_QTY = 600;

const withoutVat = (gross) => Math.round((gross * 100) / (100 + VAT_RATE));

/** Cena za fľašu bez DPH po zľave odberateľa (na zobrazenie). */
export const netPrice = (wine, account, rate = discountRate(account)) => withoutVat(unitPrice(wine, account, rate));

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

/** Firemná objednávka: cenníkové ceny, zľava odberateľa na celú objednávku, súčty s DPH aj bez. */
export function orderTotals(items, wines, account, rate = discountRate(account)) {
  const lines = [];
  for (const [id, raw] of Object.entries(items || {})) {
    const wine = wines.find((x) => String(x.id) === String(id));
    const qty = clampQty(raw);
    if (!wine || wine.inStock === false || qty === 0) continue;
    lines.push({ wine, qty, unit: wine.price, unitNet: withoutVat(wine.price), total: wine.price * qty });
  }
  const listGross = lines.reduce((s, l) => s + l.total, 0);
  const discount = Math.round(listGross * rate);
  const gross = listGross - discount;
  const net = withoutVat(gross);
  return { lines, bottles: lines.reduce((s, l) => s + l.qty, 0), listGross, discountRate: rate, discount, net, vat: gross - net, gross };
}

export function servingTemp(t) {
  if (t.color === 'sparkling') return '6 – 8 °C';
  if (t.color === 'rose') return '8 – 10 °C';
  if (t.color === 'white') return t.body >= 3 ? '10 – 12 °C' : '8 – 10 °C';
  return t.body >= 3 ? '16 – 18 °C' : '14 – 16 °C';
}

