// Generuje supabase/tests/041_pricing.test.sql: rovnaké objednávky spočítané v JS (orders.js / shop.js / b2b.js)
// a cez place_order v databáze musia mať rovnaké súčty. Použitie: node tools/price_fixtures.mjs > supabase/tests/041_pricing.test.sql
import { pathToFileURL } from 'node:url';
import { configurePricing } from '../app/js/shop.js';
import { createOrder } from '../app/js/orders.js';

export const WINES = [
  { id: 'px-1', slug: 'px-1', name: 'Rizling', price: 1105, inStock: true },
  { id: 'px-2', slug: 'px-2', name: 'Cabernet', price: 3000, inStock: true },
  { id: 'px-3', slug: 'px-3', name: 'Frizzante', price: 795, inStock: true },
];
// winery: 'w-px' (štandard 0 %) alebo 'w-px10' (štandardná firemná zľava 10 %); rate: null = štandard
export const CASES = [
  { name: 'osoba kuriér pod hranicou', who: 'person', winery: 'w-px', type: 'courier', items: { 'px-1': 2 }, rate: null },
  { name: 'osoba kuriér nad hranicou', who: 'person', winery: 'w-px', type: 'courier', items: { 'px-1': 3, 'px-2': 2 }, rate: null },
  { name: 'osoba 30 % stiahne pod hranicu', who: 'person', winery: 'w-px', type: 'courier', items: { 'px-2': 3 }, rate: 0.3 },
  { name: 'osoba 15 % zaokrúhlenie', who: 'person', winery: 'w-px', type: 'pickup', items: { 'px-1': 3, 'px-3': 1 }, rate: 0.15 },
  { name: 'firma bez zľavy', who: 'company', winery: 'w-px', type: 'pickup', items: { 'px-1': 12, 'px-3': 6 }, rate: null },
  { name: 'firma 25 %', who: 'company', winery: 'w-px', type: 'pickup', items: { 'px-1': 6, 'px-2': 6 }, rate: 0.25 },
  { name: 'firma 50 %', who: 'company', winery: 'w-px', type: 'pickup', items: { 'px-3': 7 }, rate: 0.5 },
  { name: 'firma štandard vinárstva 10 %', who: 'company', winery: 'w-px10', type: 'pickup', items: { 'px-1': 6 }, rate: null },
  { name: 'firma individuálne 0 % prebije štandard 10 %', who: 'company', winery: 'w-px10', type: 'pickup', items: { 'px-1': 6 }, rate: 0 },
];

const std = (c) => (c.who === 'company' && c.winery === 'w-px10' ? 0.1 : 0);

export function expectedTotals(c) {
  configurePricing({ companyDiscount: std(c), shipping: 490, freeFrom: 7000 });
  try {
    const account = c.who === 'company' ? { type: 'company', companyName: 'PX', ico: '60000000' } : { type: 'person', name: 'P', email: 'p@x' };
    const o = createOrder({ id: 'X', account, items: c.items, wines: WINES, fulfilment: { type: c.type, address: 'A', city: 'B' }, now: new Date(2027, 0, 4), rate: c.rate ?? std(c) });
    const t = o.totals;
    return { bottles: t.bottles, subtotal: t.subtotal, discountRate: t.discountRate, discount: t.discount, shipping: t.shipping, gross: t.gross, net: t.net, vat: t.vat };
  } finally {
    configurePricing({});
  }
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

export function fixturesSql() {
  const out = [
    '-- GENEROVANÉ: node tools/price_fixtures.mjs > supabase/tests/041_pricing.test.sql (needitovať ručne).',
    '-- Ceny z databázy (place_order) sa musia zhodovať s výpočtom appky (orders.js).',
    'begin;',
    `select plan(${CASES.length});`,
    'do $$',
    'begin',
    "  perform tests.create_user(e) from unnest(array['px-p@t', 'px-f@t']) e;",
    "  insert into wineries (slug, name, short_name, order_prefix, visibility, company_discount) values ('w-px', 'PX', 'PX', 'PX', 'public', 0), ('w-px10', 'PX10', 'PXT', 'PXT', 'public', 0.10);",
    "  insert into organizations (name, ico) values ('PX', '60000000');",
    "  insert into org_members values (tests.o('60000000'), tests.u('px-f@t'), 'owner');",
    '  insert into wines (winery_id, slug, name, category, price) select w.id, v.slug || case when w.slug = \'w-px10\' then \'-t\' else \'\' end, v.name, \'biele\', v.price',
    `    from wineries w, (values ${WINES.map((w) => `(${q(w.slug)}, ${q(w.name)}, ${w.price})`).join(', ')}) v (slug, name, price) where w.slug in ('w-px', 'w-px10');`,
    "  insert into pickup_hours (winery_id, weekday, opens, closes) select w.id, d, '09:00', '17:00' from wineries w, generate_series(0, 6) d where w.slug in ('w-px', 'w-px10');",
    "  insert into customer_links (winery_id, user_id, status) select id, tests.u('px-p@t'), 'approved' from wineries where slug in ('w-px', 'w-px10');",
    "  insert into customer_links (winery_id, org_id, status) select id, tests.o('60000000'), 'approved' from wineries where slug in ('w-px', 'w-px10');",
    'end $$;',
  ];
  for (const c of CASES) {
    const suffix = c.winery === 'w-px10' ? '-t' : '';
    const linkCol = c.who === 'company' ? "org_id = tests.o('60000000')" : "user_id = tests.u('px-p@t')";
    const items = Object.entries(c.items).map(([slug, qty]) => `tests.wine(${q(slug + suffix)})::text, ${qty}`).join(', ');
    const f = c.type === 'courier' ? "jsonb_build_object('type', 'courier', 'address', 'A', 'city', 'B')" : "jsonb_build_object('type', 'pickup', 'date', tests.today()::text)";
    out.push('select tests.as_owner();');
    out.push(`update customer_links set discount_rate = ${c.rate === null ? 'null' : c.rate} where winery_id = tests.w(${q(c.winery)}) and ${linkCol};`);
    out.push(`select tests.as_user(tests.u(${q(c.who === 'company' ? 'px-f@t' : 'px-p@t')}));`);
    out.push(`select is((select (place_order(tests.w(${q(c.winery)}), jsonb_build_object(${items}), ${f}${c.who === 'company' ? ", tests.o('60000000')" : ''})).totals),`);
    out.push(`  ${q(JSON.stringify(expectedTotals(c)))}::jsonb, ${q(c.name)});`);
  }
  out.push('select * from finish();', 'rollback;', '');
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(fixturesSql());
