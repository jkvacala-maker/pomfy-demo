// Ceny, košík a validácia účtu. Všetky sumy v centoch.

const DEFAULTS = { companyDiscount: 0.15, shipping: 490, freeFrom: 7000 };
export const pricing = { ...DEFAULTS };
/** Nastavenia vinárstva (z tabuľky). Prázdny objekt vráti predvolené hodnoty. */
export function configurePricing(cfg = {}) {
  Object.assign(pricing, DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) if (Number.isFinite(cfg[k])) pricing[k] = cfg[k];
}
// Spätná kompatibilita pre obrazovky (čítajú aktuálne hodnoty)
export const COMPANY_DISCOUNT = 0.15;
export const FREE_SHIPPING_FROM = 7000;
export const SHIPPING = 490;
export const VAT_RATE = 23;

export const isCompany = (account) => account?.type === 'company';

export function unitPrice(wine, account) {
  return isCompany(account) ? Math.round(wine.price * (1 - pricing.companyDiscount)) : wine.price;
}

export function cartTotals(cart, wines, account) {
  const byId = new Map(wines.map((w) => [String(w.id), w]));
  const lines = [];
  for (const [id, qty] of Object.entries(cart || {})) {
    const wine = byId.get(String(id));
    if (!wine || !(qty > 0)) continue;
    const unit = unitPrice(wine, account);
    lines.push({ wine, qty, unit, total: unit * qty });
  }
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const shipping = subtotal === 0 || subtotal >= pricing.freeFrom ? 0 : pricing.shipping;
  const total = subtotal + shipping;
  return { lines, subtotal, shipping, vat: Math.round((total * VAT_RATE) / (100 + VAT_RATE)), total };
}

const digits = (v) => String(v ?? '').replace(/\s+/g, '');

export function validateAccount(data) {
  const errors = {};
  if (!String(data.name ?? '').trim()) errors.name = 'Zadaj meno.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email ?? '').trim())) errors.email = 'Zadaj platný e-mail.';
  if (data.type === 'company') {
    if (!String(data.companyName ?? '').trim()) errors.companyName = 'Zadaj názov firmy.';
    if (!/^\d{8}$/.test(digits(data.ico))) errors.ico = 'IČO má 8 číslic.';
    if (!/^\d{10}$/.test(digits(data.dic))) errors.dic = 'DIČ má 10 číslic.';
    if (!String(data.address ?? '').trim()) errors.address = 'Zadaj adresu prevádzky.';
    if (!String(data.city ?? '').trim()) errors.city = 'Zadaj mesto.';
    const icDph = digits(data.icDph).toUpperCase();
    if (icDph && !/^SK\d{10}$/.test(icDph)) errors.icDph = 'IČ DPH je v tvare SK + 10 číslic.';
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export function formatPrice(cents) {
  return (cents / 100).toFixed(2).replace('.', ',') + ' €';
}
