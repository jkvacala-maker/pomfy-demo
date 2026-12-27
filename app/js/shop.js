// Ceny, košík a validácia účtu. Všetky sumy v centoch.

const DEFAULTS = { companyDiscount: 0, shipping: 490, freeFrom: 7000 };
export const pricing = { ...DEFAULTS };
/** Nastavenia vinárstva (z tabuľky). Prázdny objekt vráti predvolené hodnoty. */
export function configurePricing(cfg = {}) {
  Object.assign(pricing, DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) if (Number.isFinite(cfg[k])) pricing[k] = cfg[k];
}
export const VAT_RATE = 23;
/** Zľavy, ktoré môže vinárstvo priradiť odberateľovi (na celú objednávku). */
export const DISCOUNT_OPTIONS = [0.1, 0.15, 0.2, 0.25, 0.3, 0.5];

export const isCompany = (account) => account?.type === 'company';
const digits = (v) => String(v ?? '').replace(/\s+/g, '');

/** Kľúč odberateľa: firma podľa IČO, osoba podľa e-mailu. */
export function customerKey(c) {
  if (!c) return '';
  if (c.type === 'company' && digits(c.ico)) return `ico:${digits(c.ico)}`;
  return `mail:${String(c.email ?? '').trim().toLowerCase()}`;
}

/** Individuálna zľava odberateľa; inak štandard (firemná zľava z Nastavení, predvolene 0 %), osoby 0. */
export function discountRate(account, discounts = {}) {
  if (!account) return 0;
  const k = customerKey(account);
  if (Object.hasOwn(discounts, k)) return discounts[k];
  return isCompany(account) ? pricing.companyDiscount : 0;
}

/** Cena za fľašu po zľave odberateľa (na zobrazenie v katalógu). */
export function unitPrice(wine, account, rate = discountRate(account)) {
  return Math.round(wine.price * (1 - rate));
}

/** Košík: položky v cenníkových cenách, zľava odberateľa na celú objednávku, potom doprava. */
export function cartTotals(cart, wines, account, rate = discountRate(account)) {
  const byId = new Map(wines.map((w) => [String(w.id), w]));
  const lines = [];
  for (const [id, qty] of Object.entries(cart || {})) {
    const wine = byId.get(String(id));
    if (!wine || !(qty > 0)) continue;
    lines.push({ wine, qty, unit: wine.price, total: wine.price * qty });
  }
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const discount = Math.round(subtotal * rate);
  const goods = subtotal - discount;
  const shipping = goods === 0 || goods >= pricing.freeFrom ? 0 : pricing.shipping;
  const total = goods + shipping;
  return { lines, subtotal, discountRate: rate, discount, goods, shipping, vat: Math.round((total * VAT_RATE) / (100 + VAT_RATE)), total };
}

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
