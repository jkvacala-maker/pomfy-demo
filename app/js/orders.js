// Objednávka a jej cesta: nová → pripravuje sa → pripravená → na ceste → doručená (pri odbere: pripravená → vyzdvihnutá).
// Bez DOM; funkcie vracajú nový objekt (neprepisujú pôvodný).
import { cartTotals, discountRate, isCompany, VAT_RATE } from './shop.js';
import { orderTotals } from './b2b.js';
import { formatWhen, isoDate } from './delivery.js';

export const STATUSES = ['new', 'preparing', 'ready', 'shipped', 'done'];
const OPEN = ['new', 'preparing', 'ready', 'shipped'];

export const makeOrderId = (prefix, now) => `${prefix || 'OBJ'}-${String(now.getTime()).slice(-6)}`;
export const isOpen = (o) => OPEN.includes(o.status);

/** fulfilment: {type:'courier'|'delivery'|'pickup', date?, window?, address?, city?} */
export function createOrder({ id, account, items, wines, fulfilment, now, rate = discountRate(account) }) {
  const company = isCompany(account);
  let lines;
  let totals;
  if (company) {
    const t = orderTotals(items, wines, account, rate);
    lines = t.lines.map((l) => ({ id: l.wine.id, name: l.wine.name, qty: l.qty, unit: l.unit }));
    totals = { bottles: t.bottles, subtotal: t.listGross, discountRate: rate, discount: t.discount, shipping: 0, gross: t.gross, net: t.net, vat: t.vat };
  } else {
    const t = cartTotals(items, wines, account, rate);
    const shipping = fulfilment.type === 'courier' ? t.shipping : 0;
    const gross = t.goods + shipping;
    const net = Math.round((gross * 100) / (100 + VAT_RATE));
    lines = t.lines.map((l) => ({ id: l.wine.id, name: l.wine.name, qty: l.qty, unit: l.unit }));
    totals = { bottles: t.lines.reduce((s, l) => s + l.qty, 0), subtotal: t.subtotal, discountRate: rate, discount: t.discount, shipping, gross, net, vat: gross - net };
  }
  const at = now.toISOString();
  return {
    id,
    createdAt: at,
    customer: {
      type: company ? 'company' : 'person',
      name: account?.name || '',
      email: account?.email || '',
      phone: account?.phone || fulfilment.phone || '',
      ...(company ? { companyName: account.companyName, ico: account.ico } : {}),
    },
    items: Object.fromEntries(lines.map((l) => [l.id, l.qty])),
    lines,
    fulfilment: {
      ...fulfilment,
      ...(fulfilment.type !== 'pickup' ? { address: fulfilment.address || account?.address || '', city: fulfilment.city || account?.city || '' } : {}),
    },
    totals,
    status: 'new',
    picked: {},
    history: [{ status: 'new', at }],
    seen: 'new',
  };
}

const withStatus = (o, status, now) => ({ ...o, status, history: [...o.history, { status, at: now.toISOString() }] });

export function togglePicked(order, wineId, now) {
  if (!['new', 'preparing'].includes(order.status)) return order;
  const picked = { ...order.picked };
  if (picked[wineId]) delete picked[wineId]; else picked[wineId] = true;
  const o = { ...order, picked };
  return o.status === 'new' && Object.keys(picked).length ? withStatus(o, 'preparing', now) : o;
}

export const allPicked = (o) => o.lines.every((l) => o.picked[l.id]);

export function advance(order, now) {
  const pickup = order.fulfilment.type === 'pickup';
  switch (order.status) {
    case 'new':
    case 'preparing': return allPicked(order) ? withStatus(order, 'ready', now) : order;
    case 'ready': return withStatus(order, pickup ? 'done' : 'shipped', now);
    case 'shipped': return withStatus(order, 'done', now);
    default: return order;
  }
}

export function nextAction(order) {
  const type = order.fulfilment.type;
  switch (order.status) {
    case 'new':
    case 'preparing': return { label: 'Pripravené', status: 'ready', enabled: allPicked(order) };
    case 'ready':
      if (type === 'pickup') return { label: 'Vyzdvihnuté', status: 'done', enabled: true };
      return { label: type === 'courier' ? 'Odovzdané kuriérovi' : 'Odchod na cestu', status: 'shipped', enabled: true };
    case 'shipped': return { label: 'Doručené', status: 'done', enabled: true };
    default: return null;
  }
}

export function statusLabel(order) {
  const type = order.fulfilment.type;
  return {
    new: 'Nová',
    preparing: 'Pripravuje sa',
    ready: type === 'pickup' ? 'Pripravená na vyzdvihnutie' : 'Pripravená',
    shipped: type === 'courier' ? 'U kuriéra' : 'Na ceste',
    done: type === 'pickup' ? 'Vyzdvihnutá' : 'Doručená',
  }[order.status] || order.status;
}

/** Správa pre zákazníka pri zmene stavu, alebo null. */
export function notificationFor(order, settings, now) {
  const f = order.fulfilment;
  const when = f.date ? (f.date === isoDate(now) ? 'dnes' : formatWhen(f.date)) : '';
  if (order.status === 'shipped' && f.type === 'delivery') {
    return { title: 'Vaše víno je na ceste 🚚', body: `Dorazí ${when} medzi ${f.window} na adresu ${f.address}, ${f.city}.` };
  }
  if (order.status === 'shipped' && f.type === 'courier') {
    return { title: 'Víno sme odovzdali kuriérovi 📦', body: 'Kuriér ho doručí do 1 – 2 pracovných dní. Pred doručením vám zavolá.' };
  }
  if (order.status === 'ready' && f.type === 'pickup') {
    return { title: 'Víno je pripravené na vyzdvihnutie 🍷', body: `Vyzdvihnite si ho ${when} (${f.window}) na adrese ${settings.address}, ${settings.city}.` };
  }
  if (order.status === 'done') {
    return { title: f.type === 'pickup' ? 'Ďakujeme za návštevu 🥂' : 'Doručené 🥂', body: 'Na zdravie! Tešíme sa na ďalšiu objednávku.' };
  }
  return null;
}

/** Čo pripraviť: súčet fliaš po vínach za otvorené objednávky (new, preparing), voliteľne za deň. */
export function pickList(orders, date) {
  const map = new Map();
  for (const o of orders) {
    if (!['new', 'preparing'].includes(o.status)) continue;
    if (date && o.fulfilment.date !== date) continue;
    for (const l of o.lines) {
      const cur = map.get(l.id) || { id: l.id, name: l.name, qty: 0, orders: 0 };
      cur.qty += l.qty;
      cur.orders += 1;
      map.set(l.id, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty);
}

/** Denný prehľad: objednávky, fľaše a suma s DPH podľa dňa objednania, od dneška dozadu, aj dni bez objednávok. */
export function dailySummary(orders, now, days = 14) {
  const rows = [];
  const index = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const row = { date: isoDate(d), orders: 0, bottles: 0, gross: 0 };
    rows.push(row);
    index.set(row.date, row);
  }
  for (const o of orders) {
    const row = index.get(isoDate(new Date(o.createdAt)));
    if (!row) continue;
    row.orders += 1;
    row.bottles += o.totals.bottles;
    row.gross += o.totals.gross;
  }
  return rows;
}

export const sumDays = (rows) => rows.reduce((s, r) => ({ orders: s.orders + r.orders, bottles: s.bottles + r.bottles, gross: s.gross + r.gross }), { orders: 0, bottles: 0, gross: 0 });
