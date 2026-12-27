// Ukážkové dáta: firma bez registrácie, jej doručená objednávka a prichádzajúce objednávky pre admina.
import { advance, createOrder, togglePicked } from './orders.js';
import { deliverySlots, isoDate, pickupSlots } from './delivery.js';
import { CARTON } from './b2b.js';

const PREFERRED = [
  'rizling-rynsky-2025-polosuche-075l',
  'sauvignon-blanc-2026-suche-075l',
  'pinot-noir-2022-selection-suche-075l',
  'dom-pomfygnon-frizzante-blanc-2026-polosuche-075l',
];
const QTY = [12, 12, 6, 6];

export function demoCompany(settings, regions) {
  return {
    type: 'company',
    demo: true,
    name: 'Ukážkový zákazník',
    email: 'demo@example.sk',
    companyName: `${settings.shortName} Demo s.r.o.`,
    ico: '12345678',
    dic: '2020123456',
    icDph: 'SK2020123456',
    address: settings.address || 'Hlavná 1',
    city: settings.city || 'Bratislava',
    region: (regions.find((r) => r.id === 'male-karpaty') || regions[0])?.id || 'ostatne',
  };
}

function demoItems(wines, count = 4) {
  const stock = wines.filter((w) => w.inStock !== false);
  const chosen = PREFERRED.map((id) => stock.find((w) => w.id === id)).filter(Boolean);
  for (const w of stock) if (chosen.length < count && !chosen.includes(w)) chosen.push(w);
  return Object.fromEntries(chosen.slice(0, count).map((w, i) => [w.id, QTY[i] ?? CARTON]));
}

const minus = (d, days, h = 10) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - days, h);

/** Jedna doručená objednávka ukážkovej firmy (posledný rozvozový deň aspoň 7 dní dozadu). */
export function demoHistory(w, company, now) {
  const region = w.regions.find((r) => r.id === company.region) || w.regions[0];
  const day = minus(now, 7);
  while (!region.days.includes(day.getDay())) day.setDate(day.getDate() - 1);
  let o = createOrder({
    id: `${w.settings.orderPrefix}-DEMO01`,
    account: company,
    items: demoItems(w.wines),
    wines: w.wines,
    fulfilment: { type: 'delivery', date: isoDate(day), window: (region.windows || ['8:00 – 11:00'])[0] },
    now: minus(day, 2),
  });
  for (const l of o.lines) o = togglePicked(o, l.id, minus(day, 1, 15));
  o = advance(o, minus(day, 1, 16));
  o = advance(o, new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8));
  o = advance(o, new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10));
  return [{ ...o, seen: 'done' }];
}

/** Tri nové objednávky (firma s rozvozom, osoba s odberom, osoba s kuriérom), aby mal admin čo pripravovať. */
export function demoInbox(w, now) {
  const stock = w.wines.filter((x) => x.inStock !== false);
  const pick = (i) => stock[i % stock.length].id;
  const p = w.settings.orderPrefix;
  const regions = w.regions;
  const bistro = { type: 'company', name: 'Ján Malý', email: 'bistro@example.sk', companyName: 'Bistro Pod Lipou s.r.o.', ico: '87654321', dic: '2021987654', address: 'Lipová 3', city: 'Pezinok', region: regions[0]?.id };
  const slot = deliverySlots(bistro.region, now, 3, { regions, cutoffHour: w.settings.cutoffHour })[0];
  const pickup = pickupSlots(w.pickup, now, 14)[0];
  const orders = [
    createOrder({ id: `${p}-D101`, account: bistro, items: { [pick(0)]: 18, [pick(3)]: 12, [pick(5)]: 6 }, wines: w.wines,
      fulfilment: { type: 'delivery', date: slot?.date, window: slot?.windows.find((x) => x.free)?.label }, now: minus(now, 0, now.getHours() - 1) }),
    createOrder({ id: `${p}-D102`, account: { type: 'person', name: 'Eva Nováková', email: 'eva@example.sk', phone: '0905 123 456' }, items: { [pick(1)]: 3, [pick(2)]: 2 }, wines: w.wines,
      fulfilment: { type: 'pickup', date: pickup?.date, window: pickup?.windows[0].label }, now: minus(now, 0, now.getHours() - 2) }),
    createOrder({ id: `${p}-D103`, account: { type: 'person', name: 'Peter Kováč', email: 'peter@example.sk', phone: '0911 222 333' }, items: { [pick(0)]: 6 }, wines: w.wines,
      fulfilment: { type: 'courier', address: 'Kvetná 12', city: '917 01 Trnava' }, now: minus(now, 1, 19) }),
  ];
  return orders;
}
