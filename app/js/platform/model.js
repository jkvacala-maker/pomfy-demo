// Prevody riadkov z databázy na tvary, s ktorými pracujú moduly dema (shop, b2b, delivery, orders). Bez DOM.
export const DISCOUNTS = [0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.5];
export const pct = (r) => `${Math.round(Number(r) * 100)} %`;

export const toWine = (r) => ({
  id: r.id, slug: r.slug, name: r.name, price: r.price, regularPrice: r.regular_price ?? null, image: r.image || '',
  category: r.category, summary: r.summary || '', description: r.description || '', inStock: r.available !== false, taste: r.taste || {},
});

export const toRegion = (r) => ({ id: r.code, uuid: r.id, label: r.name, days: r.days || [], windows: r.windows || [] });

/** '09:00:00' → '9:00' */
export const shortTime = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  return m ? `${Number(m[1])}:${m[2]}` : '';
};
export const toPickup = (rows) => [...rows].sort((a, b) => a.weekday - b.weekday).map((r) => ({ day: r.weekday, label: `${shortTime(r.opens)} – ${shortTime(r.closes)}` }));

export const toSettings = (w) => ({
  name: w.name, shortName: w.short_name, about: w.about || '', address: w.address || '', city: w.city || '', phone: w.phone || '', email: w.email || '',
  logo: w.logo_path || '', colorMain: w.color_main, colorAccent: w.color_accent, companyDiscount: Number(w.company_discount) || 0,
  shipping: w.shipping, freeFrom: w.free_from, cutoffHour: w.cutoff_hour, orderPrefix: w.order_prefix,
});

/** Zľava odberateľa: individuálna (aj 0) má prednosť, inak štandard vinárstva pre firmy, 0 pre osoby. */
export function rateFor(link, winery, asCompany) {
  if (link && link.discount_rate !== null && link.discount_rate !== undefined) return Number(link.discount_rate);
  return asCompany ? Number(winery?.company_discount) || 0 : 0;
}

/** Riadok objednávky → tvar pre statusLabel / nextAction / notificationFor z orders.js. */
export const orderView = (r) => ({
  id: r.id, number: r.number, status: r.status, createdAt: r.created_at, customer: r.customer || {}, orgId: r.org_id, wineryId: r.winery_id,
  fulfilment: { ...(r.fulfilment || {}), type: r.fulfilment_type },
  lines: (r.lines || []).map((l) => ({ id: l.id, name: l.name, qty: l.qty, unit: l.unit })),
  picked: r.picked || {}, totals: r.totals || {}, cancelReason: r.cancel_reason || '',
});

export function stockLevel(r) {
  if (r.stock === null || r.stock === undefined) return 'untracked';
  if (r.stock <= 0) return 'out';
  return r.stock <= r.low_stock ? 'low' : 'ok';
}

export const salesRows = (rows) => rows.map((r) => ({ date: r.day, orders: r.orders, bottles: r.bottles, gross: r.gross }));

/** Košík {wine_id: qty} → položky pre place_order (len kladné celé čísla). */
export function toItems(cart) {
  const out = {};
  for (const [id, q] of Object.entries(cart || {})) {
    const n = Math.floor(Number(q));
    if (n > 0) out[id] = Math.min(n, 600);
  }
  return out;
}

export function validateOrg(d) {
  const errors = {};
  const digits = (v) => String(v ?? '').replace(/\s+/g, '');
  if (!String(d.name ?? '').trim()) errors.name = 'Zadajte názov firmy.';
  if (!/^\d{8}$/.test(digits(d.ico))) errors.ico = 'IČO má 8 číslic.';
  if (d.dic && !/^\d{10}$/.test(digits(d.dic))) errors.dic = 'DIČ má 10 číslic.';
  if (!String(d.address ?? '').trim()) errors.address = 'Zadajte adresu prevádzky.';
  if (!String(d.city ?? '').trim()) errors.city = 'Zadajte mesto.';
  return { ok: !Object.keys(errors).length, errors, value: { name: String(d.name ?? '').trim(), ico: digits(d.ico), dic: digits(d.dic), address: String(d.address ?? '').trim(), city: String(d.city ?? '').trim() } };
}

export const inviteLink = (base, token) => `${base}#/pozvanka/${encodeURIComponent(token)}`;
export const joinLink = (base, slug, code) => `${base}#/pridat/${encodeURIComponent(slug)}${code ? `/${encodeURIComponent(code)}` : ''}`;

export const STATUS_TEXT = { pending: 'čaká na schválenie', approved: 'schválený', blocked: 'zablokovaný' };
export const STOCK_KIND = { receipt: 'Príjem', count: 'Inventúra', adjust: 'Korekcia', order: 'Objednávka', cancel: 'Zrušenie' };

/** Otváracie hodiny „9:00 – 17:00“ → hodinové okná na výber pri odbere. */
export function hourSlots(label) {
  const m = String(label || '').match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  if (!m) return label ? [label] : [];
  const from = Number(m[1]) * 60 + Number(m[2]);
  const to = Number(m[3]) * 60 + Number(m[4]);
  const t = (x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
  const out = [];
  for (let a = from; a < to; a += 60) out.push(`${t(a)} – ${t(Math.min(a + 60, to))}`);
  return out;
}

/** Cesta objednávky podľa spôsobu doručenia: kroky, ktorý je hotový, aktuálny a kedy nastal. */
export const ORDER_STEPS = {
  pickup: [['new', 'Prijatá'], ['preparing', 'Pripravuje sa'], ['ready', 'Pripravená na odber'], ['done', 'Vyzdvihnutá']],
  delivery: [['new', 'Prijatá'], ['preparing', 'Pripravuje sa'], ['ready', 'Pripravená'], ['shipped', 'Na ceste'], ['done', 'Doručená']],
  courier: [['new', 'Prijatá'], ['preparing', 'Pripravuje sa'], ['ready', 'Pripravená'], ['shipped', 'Odoslaná kuriérom'], ['done', 'Doručená']],
};
export function orderProgress(status, type, events = []) {
  const steps = ORDER_STEPS[type] || ORDER_STEPS.courier;
  const at = {};
  for (const e of events) if (!at[e.status]) at[e.status] = e.at;
  if (status === 'cancelled') {
    const reached = steps.filter(([s]) => at[s]);
    return [...reached.map(([s, label]) => ({ status: s, label, state: 'done', at: at[s] })), { status: 'cancelled', label: 'Zrušená', state: 'cancelled', at: at.cancelled || null }];
  }
  const idx = Math.max(0, steps.findIndex(([s]) => s === status));
  return steps.map(([s, label], i) => ({ status: s, label, state: i < idx ? 'done' : i === idx ? (s === 'done' ? 'done' : 'now') : 'todo', at: at[s] || null }));
}
