// Integračný test: presne tie dotazy, ktoré používa web (app/js/platform/data.js + RPC), proti lokálnemu Supabase v CI.
// Spustenie (v CI): API_URL=… ANON_KEY=… SERVICE_ROLE_KEY=… node tests/integration/platform-live.mjs
import assert from 'node:assert/strict';
import { createApi } from '../../app/js/platform/api.js';
import * as D from '../../app/js/platform/data.js';

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
if (!API_URL || !ANON_KEY || !SERVICE_ROLE_KEY) { console.log('SKIP: chýba API_URL / ANON_KEY / SERVICE_ROLE_KEY'); process.exit(0); }

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const service = (path, body, method = 'POST') => fetch(API_URL + path, {
  method, headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}).then(async (r) => { if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return r.text(); });

async function user(email) {
  await service('/auth/v1/admin/users', { email, password: 'Test-heslo-123', email_confirm: true });
  const t = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Test-heslo-123' }) }).then((r) => r.json());
  const storage = memory();
  storage.setItem('vp.session', JSON.stringify({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Math.floor(Date.now() / 1000) + 3000, user: { id: t.user.id, email } }));
  return { id: t.user.id, api: createApi({ url: API_URL, key: ANON_KEY, storage }) };
}
const day = (plus) => new Date(Date.now() + plus * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bratislava' });
let step = 0;
const ok = (label) => console.log(`ok ${++step} ${label}`);

// Platforma založí vinárstvo, owner prijme pozvánku
const plat = await user('plat@it.sk');
await service('/rest/v1/platform_admins', { user_id: plat.id });
assert.equal((await D.me(plat.api, plat.id)).platformAdmin, true);
const token = await plat.api.rpc('create_winery', { p_slug: 'it-w', p_name: 'IT Vinárstvo', p_short_name: 'IT', p_prefix: 'IT', p_owner_email: 'owner@it.sk' });
const owner = await user('owner@it.sk');
await owner.api.rpc('accept_invitation', { p_token: token });
const om = await D.me(owner.api, owner.id);
assert.deepEqual(om.access.map((a) => [a.slug, a.role]), [['it-w', 'owner']]);
const w = await D.wineryBySlug(owner.api, 'it-w');
ok('nové vinárstvo a owner');

// Owner nastaví vinárstvo (rovnaký tvar ako formulár v Nastaveniach), víno, rozvoz, odber, sklad
await owner.api.update('wineries', { id: `eq.${w.id}` }, {
  name: 'IT Vinárstvo', short_name: 'IT', about: 'Test', address: 'Pezinská 7', city: 'Vinosady', phone: '', email: '', logo_path: '',
  color_main: '#4a1626', color_accent: '#b08d57', visibility: 'public', join_code: null, company_discount: 0, shipping: 490, free_from: 7000, cutoff_hour: 14, order_prefix: 'IT',
});
await owner.api.insert('wines', { winery_id: w.id, slug: 'it-rizling', name: 'Rizling', category: 'biele', price: 1100, summary: '', image: '', sort: 0 });
await owner.api.insert('delivery_regions', { winery_id: w.id, code: 'ba', name: 'Bratislava', days: [0, 1, 2, 3, 4, 5, 6], windows: ['8:00 – 11:00'] });
await owner.api.insert('pickup_hours', [0, 1, 2, 3, 4, 5, 6].map((d) => ({ winery_id: w.id, weekday: d, opens: '09:00', closes: '17:00' })));
const sd = await D.settingsData(owner.api, w.id);
assert.equal(sd.wines.length, 1);
assert.equal(sd.team[0].role, 'owner');
const wineId = sd.wines[0].id;
assert.equal(await owner.api.rpc('record_stock', { p_wine: wineId, p_kind: 'receipt', p_qty: 24, p_note: 'várka' }), 24);
ok('nastavenia, víno, rozvoz, odber, príjem na sklad');

// Zákazník: profil, katalóg, pridanie, objednávka
const cust = await user('cust@it.sk');
await D.saveProfile(cust.api, cust.id, { name: 'Eva Test', phone: '0900' });
await D.saveProfile(cust.api, cust.id, { name: 'Eva Testová', phone: '0900' });
assert.equal((await D.me(cust.api, cust.id)).profile.name, 'Eva Testová');
assert.ok((await D.publicWineries(cust.api)).some((x) => x.slug === 'it-w'));
const cat = await D.catalog(cust.api, w.id);
assert.equal(cat.wines[0].inStock, true);
assert.equal(cat.pickup.length, 7);
assert.equal((await cust.api.rpc('join_winery', { p_slug: 'it-w', p_code: null, p_org: null })).status, 'approved');
const po = await cust.api.rpc('place_order', { p_winery: w.id, p_items: { [wineId]: 2 }, p_fulfilment: { type: 'pickup', date: day(1), window: '9:00 – 17:00' }, p_org: null });
assert.equal(po.number, 'IT-00001');
assert.equal(po.totals.gross, 2200);
const mine = await D.myOrders(cust.api, cust.id, []);
assert.equal(mine.length, 1);
assert.equal(mine[0].wineries.short_name, 'IT');
assert.equal((await D.orderEvents(cust.api, po.id)).length, 1);
await assert.rejects(cust.api.select('wines', { select: 'stock' }), (e) => e.code === '42501');
await assert.rejects(D.customersData(cust.api, w.id), (e) => e.code === '42501');
ok('zákazník: profil, katalóg, objednávka, bez prístupu k skladu a odberateľom');

// Firma: založenie, žiadosť, schválenie so zľavou a regiónom, rozvoz
const firm = await user('firm@it.sk');
await firm.api.insert('organizations', { name: 'IT Bistro', ico: '99999999', dic: '', address: 'Hlavná 1', city: 'Pezinok' });
const fm = await D.me(firm.api, firm.id);
assert.equal(fm.orgs[0].role, 'owner');
const orgId = fm.orgs[0].id;
assert.equal((await firm.api.rpc('join_winery', { p_slug: 'it-w', p_code: null, p_org: orgId })).status, 'pending');
await assert.rejects(firm.api.rpc('place_order', { p_winery: w.id, p_items: { [wineId]: 6 }, p_fulfilment: { type: 'pickup', date: day(1) }, p_org: orgId }), (e) => e.code === '42501');
const cd = await D.customersData(owner.api, w.id);
const company = cd.list.find((x) => x.kind === 'company');
assert.equal(company.status, 'pending');
assert.equal(cd.list.find((x) => x.kind === 'person').name, 'Eva Testová');
await owner.api.update('customer_links', { id: `eq.${company.link_id}` }, { status: 'approved' });
await owner.api.update('customer_links', { id: `eq.${company.link_id}` }, { discount_rate: 0.25 });
await owner.api.update('customer_links', { id: `eq.${company.link_id}` }, { region_id: cd.regions[0].id });
const fm2 = await D.me(firm.api, firm.id);
assert.equal(fm2.links[0].status, 'approved');
assert.equal(Number(fm2.links[0].discount_rate), 0.25);
assert.equal(fm2.links[0].wineries.slug, 'it-w');
const fo = await firm.api.rpc('place_order', { p_winery: w.id, p_items: { [wineId]: 6 }, p_fulfilment: { type: 'delivery', date: day(2), window: '8:00 – 11:00', note: 'zadný vchod' }, p_org: orgId });
assert.equal(fo.totals.gross, 6600 - 1650);
assert.equal(fo.fulfilment.city, 'Pezinok');
assert.equal((await D.myOrders(firm.api, firm.id, [orgId])).length, 1);
ok('firma: žiadosť, schválenie, zľava 25 %, rozvoz');

// Staff: príprava, sklad, prehľad, pozvánky
assert.equal((await D.wineryOrders(owner.api, w.id)).length, 2);
assert.equal((await D.wineryOrder(owner.api, w.id, fo.id)).number, 'IT-00002');
assert.equal((await owner.api.rpc('toggle_picked', { p_order: fo.id, p_line: wineId })).status, 'preparing');
assert.equal((await owner.api.rpc('advance_order', { p_order: fo.id })).status, 'ready');
assert.equal((await owner.api.rpc('advance_order', { p_order: fo.id })).status, 'shipped');
let st = await D.stockData(owner.api, w.id);
assert.equal(st.rows[0].stock, 16);
assert.equal(st.moves.length, 3);
assert.equal(st.moves[0].wines.name, 'Rizling');
const week = await D.sales(owner.api, w.id, 7);
assert.equal(week.reduce((s, r) => s + r.orders, 0), 2);
assert.equal(typeof await owner.api.rpc('create_invitation', { p_kind: 'customer', p_email: 'novy@it.sk', p_winery: w.id, p_org: null, p_role: '' }), 'string');
assert.equal(typeof await owner.api.rpc('create_invitation', { p_kind: 'winery_admin', p_email: 'staff@it.sk', p_winery: w.id, p_org: null, p_role: 'staff' }), 'string');
ok('staff: príprava, sklad, prehľad, pozvánky');

// Zákazník zruší novú objednávku → fľaše späť na sklad
assert.equal((await cust.api.rpc('cancel_order', { p_order: po.id, p_reason: 'zrušené zákazníkom' })).status, 'cancelled');
st = await D.stockData(owner.api, w.id);
assert.equal(st.rows[0].stock, 18);
ok('zrušenie vráti sklad');

console.log('PLATFORM LIVE PASS');
