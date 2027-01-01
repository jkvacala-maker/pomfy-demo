// Smoke platformy: obrazovky so zjednodušeným DOM proti falošnému Supabase. Hľadá výnimky, "undefined"/"NaN"
// v HTML a overuje, že akcie volajú správne serverové funkcie. Spustenie: node tests/smoke/platform-smoke.mjs [customer|staff|guest]
const MODE = process.argv[2] || 'customer';
const els = new Map();
const el = (id) => {
  if (!els.has(id)) els.set(id, { id, innerHTML: '', textContent: '', href: '', onclick: null, onsubmit: null, classList: { add() {}, remove() {}, toggle() {} }, querySelectorAll: () => [], querySelector: () => null });
  return els.get(id);
};
const listeners = {};
globalThis.document = { getElementById: el, body: { classList: { add() {}, remove() {}, toggle() {} } }, documentElement: { style: { setProperty() {} } } };
// Ako v prehliadači: zmena hash spustí hashchange (asynchrónne).
let currentHash = '';
globalThis.location = {
  origin: 'https://x.github.io', pathname: '/pomfy-demo/platforma/', search: '',
  get hash() { return currentHash; },
  set hash(v) { const next = v.startsWith('#') || !v ? v : `#${v}`; if (next !== currentHash) { currentHash = next; setTimeout(() => listeners.hashchange?.(), 0); } },
};
globalThis.history = { replaceState: (a, b, url) => { currentHash = url.slice(url.indexOf('#')); } };
globalThis.window = { addEventListener: (n, f) => { listeners[n] = f; }, scrollTo() {} };
globalThis.FormData = class { constructor(f) { this.d = f.__data || {}; } entries() { return Object.entries(this.d); } };
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
globalThis.localStorage = store();
globalThis.sessionStorage = store();

const UID = 'u-1';
const WID = 'w-pomfy';
const jwt = `h.${Buffer.from(JSON.stringify({ sub: UID, email: 'eva@x.sk' })).toString('base64url')}.s`;
if (MODE !== 'guest') localStorage.setItem('vp.session', JSON.stringify({ access_token: jwt, refresh_token: 'r', expires_at: 4102444800, user: { id: UID, email: 'eva@x.sk' } }));

const winery = { id: WID, slug: 'pomfy', name: 'Vinárstvo Martin Pomfy', short_name: 'Pomfy', about: 'Malé Karpaty', address: 'Pezinská 7', city: '902 01 Vinosady', phone: '', email: '', logo_path: '', color_main: '#4a1626', color_accent: '#b08d57', visibility: 'public', company_discount: 0, shipping: 490, free_from: 7000, cutoff_hour: 14, order_prefix: 'PMF' };
const wines = [
  { id: 'v-1', slug: 'rizling', name: 'Rizling rýnsky', category: 'biele', price: 1106, regular_price: null, image: '', summary: '', description: '', available: true, taste: {}, active: true, sort: 0 },
  { id: 'v-2', slug: 'frankovka', name: 'Frankovka', category: 'cervene', price: 1290, regular_price: null, image: '', summary: '', description: '', available: false, taste: {}, active: true, sort: 1 },
];
const org = { id: 'o-1', name: 'Bistro Pod Lipou', ico: '12345678', dic: '', address: 'Hlavná 1', city: 'Pezinok' };
const order = { id: 'ord-1', winery_id: WID, number: 'PMF-00001', placed_by: UID, org_id: null, status: 'new', fulfilment_type: 'pickup', fulfilment: { date: '2027-01-09', window: '9:00 – 17:00' }, customer: { type: 'person', name: 'Eva', email: 'eva@x.sk' }, lines: [{ id: 'v-1', slug: 'rizling', name: 'Rizling rýnsky', qty: 2, unit: 1106 }], totals: { bottles: 2, subtotal: 2212, discountRate: 0, discount: 0, shipping: 0, gross: 2212, net: 1798, vat: 414 }, picked: {}, cancel_reason: null, created_at: new Date().toISOString(), wineries: { slug: 'pomfy', short_name: 'Pomfy' } };
const staff = MODE === 'staff';
const roadOrder2 = { ...order, id: 'ord-3', number: 'PMF-00003', status: 'ready', fulfilment_type: 'courier', fulfilment: { type: 'courier', address: 'Mierová 5', city: 'Senec', phone: '0900 111 222' }, customer: { type: 'person', name: 'Peter Kováč' } };
const roadOrder = { ...order, id: 'ord-2', number: 'PMF-00002', status: 'ready', fulfilment_type: 'delivery', org_id: 'o-1', fulfilment: { type: 'delivery', date: '2027-01-08', window: '8:00 – 11:00', address: 'Hlavná 5', city: 'Pezinok' }, customer: { type: 'company', companyName: 'Bistro Pod Lipou', ico: '12345678' } };
const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);

const calls = [];
const REST = {
  profiles: () => [{ name: 'Eva Nová', phone: '0900' }],
  org_members: () => [{ role: 'owner', organizations: org }],
  customer_links: () => [{ id: 'l-1', winery_id: WID, user_id: null, org_id: 'o-1', status: 'approved', discount_rate: 0.25, region_id: 'r-1', wineries: winery }],
  wineries: () => [winery],
  wines: () => wines,
  delivery_regions: () => [{ id: 'r-1', code: 'ba', name: 'Bratislava', days: [0, 1, 2, 3, 4, 5, 6], windows: ['8:00 – 11:00', '13:00 – 16:00'] }],
  pickup_hours: () => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ weekday: d, opens: '09:00:00', closes: '17:00:00' })),
  orders: () => (staff ? [order, roadOrder, roadOrder2] : [order]),
  order_events: () => [{ status: 'new', note: '', at: order.created_at }],
  stock_moves: () => [{ kind: 'receipt', delta: 24, stock_after: 24, note: 'nová várka', at: order.created_at, wines: { name: 'Rizling rýnsky' } }],
};
const RPC = {
  my_access: () => (staff ? [{ winery_id: WID, slug: 'pomfy', name: winery.name, role: 'owner' }] : []),
  is_platform_admin: () => staff,
  place_order: (a) => ({ ...order, id: 'ord-2', number: 'PMF-00002', ...a }),
  cancel_order: () => ({ ...order, status: 'cancelled' }),
  join_winery: () => ({ id: 'l-2', status: 'approved' }),
  join_by_code: () => ({ slug: 'pomfy', status: 'approved' }),
  accept_invitation: () => ({ kind: 'customer', winery_id: WID }),
  stock_overview: () => [{ id: 'v-1', slug: 'rizling', name: 'Rizling rýnsky', stock: 8, low_stock: 12, available: true, last_move: order.created_at }, { id: 'v-2', slug: 'frankovka', name: 'Frankovka', stock: null, low_stock: 12, available: false, last_move: null }],
  winery_customers: () => [
    { link_id: 'l-1', kind: 'company', user_id: null, org_id: 'o-1', name: 'Bistro Pod Lipou', email: '', ico: '12345678', city: 'Pezinok', status: 'pending', discount_rate: null, region_id: null, orders: 0, bottles: 0, gross: 0, last_order: null, created_at: order.created_at },
    { link_id: 'l-3', kind: 'person', user_id: 'u-9', org_id: null, name: 'Peter Kováč', email: 'p@k.sk', ico: '', city: '', status: 'approved', discount_rate: 0.1, region_id: null, orders: 3, bottles: 14, gross: 15400, last_order: order.created_at, created_at: order.created_at },
  ],
  sales_daily: () => Array.from({ length: 30 }, (_, i) => ({ day: iso(new Date(today.getTime() - i * 864e5)), orders: i % 3, bottles: (i % 3) * 6, gross: (i % 3) * 6636 })),
  sales_report: (a) => ({ from: a.p_from, to: a.p_to,
    days: [{ day: a.p_to, orders: 3, bottles: 14, gross: 15400, p_orders: 2, p_gross: 5400, c_orders: 1, c_gross: 10000 }, { day: a.p_from, orders: 0, bottles: 0, gross: 0, p_orders: 0, p_gross: 0, c_orders: 0, c_gross: 0 }],
    wines: [{ month: a.p_to.slice(0, 7), seg: 'p', wine: 'v-1', name: 'Rizling rýnsky', bottles: 4, revenue: 4424 }, { month: a.p_to.slice(0, 7), seg: 'c', wine: 'v-2', name: 'Frankovka', bottles: 10, revenue: 9000 }] }),
  winery_team: () => [{ user_id: UID, email: 'eva@x.sk', name: 'Eva', role: 'owner', is_me: true }, { user_id: 'u-5', email: 'jan@x.sk', name: '', role: 'staff', is_me: false }],
  winery_join_code: () => 'VINO24',
  toggle_picked: () => ({ ...order, status: 'preparing' }),
  advance_order: () => ({ ...order, status: 'ready' }),
  record_stock: () => 32,
  create_invitation: () => 'tok123',
  create_winery: () => 'tok999',
};
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  if (u.hostname === 'nominatim.openstreetmap.org') {
    const text = u.searchParams.get('q') || '';
    const pt = /Pezinok/.test(text) ? { lat: '48.289', lon: '17.266' } : /Senec/.test(text) ? { lat: '48.219', lon: '17.400' } : { lat: '48.311', lon: '17.287' };
    return { ok: true, status: 200, json: async () => [pt] };
  }
  const body = opts.body ? JSON.parse(opts.body) : undefined;
  calls.push({ method: opts.method || 'GET', path: u.pathname, query: u.search, body });
  let data;
  if (u.pathname.startsWith('/rest/v1/rpc/')) data = RPC[u.pathname.split('/').pop()]?.(body);
  else if (u.pathname.startsWith('/rest/v1/')) data = (opts.method || 'GET') === 'GET' ? REST[u.pathname.split('/').pop()]?.() ?? [] : null;
  else if (u.pathname.startsWith('/auth/v1/otp')) data = {};
  else if (u.pathname.startsWith('/auth/v1/verify')) data = { access_token: jwt, refresh_token: 'r', expires_in: 3600, user: { id: UID, email: 'eva@x.sk' } };
  return { ok: true, status: 200, text: async () => (data === undefined || data === null ? '' : JSON.stringify(data)) };
};

await import('../../app/js/platform/main.js');
const view = el('view');
const settle = () => new Promise((r) => setTimeout(r, 30));
let failed = 0;
const html = () => view.innerHTML;
const expect = (label, cond) => { if (!cond) { failed++; console.log('EXPECT FAILED', label); } };
async function go(hash, label = hash) {
  currentHash = hash;
  try { await listeners.hashchange(); } catch (e) { failed++; console.log('THROW', label, e.stack.split('\n').slice(0, 3).join(' | ')); return; }
  await settle();
  const bad = html().match(/.{40}(undefined|NaN|\[object|⚠️).{40}/);
  if (bad) { failed++; console.log('BAD HTML', label, bad[0]); } else console.log('ok', label, html().length);
  if (process.env.SNAP) console.log('SNAP', label, html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 600));
}
const target = (sel, data = {}) => ({ closest: (s) => (s === sel ? { dataset: data } : null) });
const click = async (sel, data) => { await view.onclick?.({ target: target(sel, data) }); await settle(); };
const submit = async (id, data) => { await el(id).onsubmit({ preventDefault() {}, target: { __data: data, dataset: {}, querySelector: () => null } }); await settle(); };
const rpcCalls = (fn) => calls.filter((c) => c.path === `/rest/v1/rpc/${fn}`);
await settle();

if (MODE === 'guest') {
  expect('guest lands on login', location.hash === '#/prihlasenie' && html().includes('Poslať kód'));
  await submit('mail', { email: 'Eva@X.sk' });
  expect('code sent to lower-cased e-mail', calls.some((c) => c.path === '/auth/v1/otp' && c.body.email === 'eva@x.sk' && c.query.includes('redirect_to')));
  expect('code form shown', location.hash.startsWith('#/prihlasenie?email=') && html().includes('Kód z e-mailu'));
  await submit('code', { code: '123 456' });
  expect('verified and home', calls.some((c) => c.path === '/auth/v1/verify' && c.body.token === '123456') && location.hash === '#/');
  sessionStorage.setItem('vp.pending', '#/pozvanka/abc');
  localStorage.setItem('vp.session', 'null');
  location.hash = '#access_token=AAA.' + Buffer.from(JSON.stringify({ sub: 'u-2' })).toString('base64url') + '.s&refresh_token=R&expires_in=3600';
  console.log('ok magic link fragment handled by start-up code path (covered by api tests)');
}

if (MODE === 'customer') {
  await go('#/', 'home');
  expect('home greets and lists wineries', html().includes('Dobrý deň, Eva') && html().includes('Vinárstvo Martin Pomfy'));
  expect('no staff section for customer', !html().includes('Winery Staff'));
  await go('#/v/pomfy', 'shop as me');
  expect('sold-out shown', html().includes('Vypredané'));
  await click('[data-inc]', { inc: 'v-1' });
  await click('[data-inc]', { inc: 'v-1' });
  expect('cart stored', JSON.parse(localStorage.getItem('vp.cart.pomfy.me'))['v-1'] === 2);
  await go('#/v/pomfy/kosik', 'checkout person');
  expect('courier default with shipping', html().includes('Kuriér') && html().includes('4,90'));
  await submit('co', { address: 'Kvetná 2', city: '917 01 Trnava', phone: '0900', note: '' });
  const po = rpcCalls('place_order').at(-1);
  expect('place_order as person courier', po && po.body.p_org === null && po.body.p_fulfilment.type === 'courier' && po.body.p_items['v-1'] === 2);
  expect('went to order', location.hash === '#/o/ord-2');
  await go('#/v/pomfy', 'shop again');
  await click('[data-as]', { as: 'o-1' });
  await go('#/v/pomfy', 'shop as company');
  expect('company sees net price and discount', html().includes('bez DPH') && html().includes('25 %'));
  await click('[data-inc]', { inc: 'v-1' });
  expect('company steps by carton', JSON.parse(localStorage.getItem('vp.cart.pomfy.o-1'))['v-1'] === 6);
  await go('#/v/pomfy/kosik', 'checkout company');
  expect('company delivery offered with discount', html().includes('Rozvoz') && html().includes('Vaša zľava 25 %'));
  await submit('co', { window: '13:00 – 16:00', phone: '', note: 'zadný vchod' });
  const pc = rpcCalls('place_order').at(-1);
  expect('place_order as company delivery', pc.body.p_org === 'o-1' && pc.body.p_fulfilment.type === 'delivery' && pc.body.p_fulfilment.window === '13:00 – 16:00' && pc.body.p_items['v-1'] === 6);
  await go('#/objednavky', 'orders');
  expect('order listed', html().includes('PMF-00001'));
  await go('#/o/ord-1', 'order detail');
  await click('[data-cancel]');
  expect('cancel called', rpcCalls('cancel_order').length === 1);
  await go('#/firmy', 'firms');
  await submit('org', { name: 'Nová firma', ico: '87 654 321', dic: '', address: 'A 1', city: 'B' });
  expect('organization inserted with digits', calls.some((c) => c.method === 'POST' && c.path === '/rest/v1/organizations' && c.body.ico === '87654321'));
  await go('#/ucet', 'account');
  expect('account shows e-mail and address fields', html().includes('name="email"') && html().includes('name="address"') && html().includes('name="city"'));
  await go('#/', 'home again');
  expect('home: access status text', html().includes('Prístup schválený') && !html().includes('Osobne:'));
  await submit('join', { code: 'vino24' });
  expect('home: join only by code', rpcCalls('join_by_code').at(-1)?.body.p_code === 'vino24');
  await go('#/pridat/pomfy/VINO24', 'join link');
  await click('[data-join]', { join: 'me' });
  expect('join with code', rpcCalls('join_winery').at(-1)?.body.p_code === 'VINO24');
  await go('#/pozvanka/tok', 'invitation');
  expect('invitation accepted', rpcCalls('accept_invitation').length === 1);
  await go('#/admin/pomfy', 'admin denied');
  expect('customer has no admin access', html().includes('nemáte prístup'));
}

if (MODE === 'staff') {
  await go('#/', 'home staff');
  expect('staff and platform entries', html().includes('Winery Staff') && html().includes('Správa platformy'));
  await go('#/admin/pomfy', 'inbox');
  expect('inbox: order listed, open filter renamed', html().includes('PMF-00001') && html().includes('Otvorené') && !html().includes('Aktívne'));
  await go('#/admin/pomfy?filter=rozvoz', 'inbox delivery filter');
  expect('delivery filter lists road order and route button', html().includes('Bistro Pod Lipou') && html().includes('/rozvoz'));
  await go('#/admin/pomfy/rozvoz', 'delivery route');
  expect('route screen: ready order with address and plan button', html().includes('Pripravené na naloženie') && html().includes('Hlavná 5, Pezinok') && html().includes('data-plan'));
  await click('[data-plan]', {});
  await settle();
  expect('route computed with 2 stops, maps links and depart', html().includes('Trasa · 2 zastávky') && html().includes('google.com/maps/dir') && html().includes('maps.apple.com') && html().includes('data-depart'));
  const firstStop = html().indexOf('Bistro Pod Lipou') < html().indexOf('Peter Kováč') ? 'Bistro' : 'Peter';
  await click('[data-move]', { move: '0', dir: '1' });
  const moved = el('rresult').innerHTML;
  expect('stop moved down manually', moved.includes('upravili ručne') && (firstStop === 'Bistro' ? moved.indexOf('Peter Kováč') < moved.indexOf('Bistro Pod Lipou') : moved.indexOf('Bistro Pod Lipou') < moved.indexOf('Peter Kováč')));
  await click('[data-best]', {});
  expect('best order restored', !el('rresult').innerHTML.includes('upravili ručne'));
  await click('[data-depart]', {});
  expect('depart advances ready orders', rpcCalls('advance_order').length >= 2);
  await go('#/admin/pomfy?filter=cancelled', 'inbox cancelled');
  await go('#/admin/pomfy/obj/ord-1', 'order detail');
  expect('ready disabled until picked', html().includes('data-next disabled'));
  await click('[data-pick]', { pick: 'v-1' });
  expect('toggle_picked called', rpcCalls('toggle_picked')[0]?.body.p_line === 'v-1');
  await submit('cancel', { reason: '' });
  expect('cancel needs reason', rpcCalls('cancel_order').length === 0);
  await submit('cancel', { reason: 'chýba etiketa' });
  expect('cancel with reason', rpcCalls('cancel_order')[0]?.body.p_reason === 'chýba etiketa');
  await go('#/admin/pomfy/sklad', 'stock');
  expect('stock levels shown', html().includes('8 fl. · dochádza') && html().includes('nesleduje sa') && html().includes('nová várka'));
  await click('[data-untrack]', { untrack: 'v-1' });
  expect('untrack called', rpcCalls('untrack_stock').length === 1);
  await go('#/admin/pomfy/odberatelia', 'customers');
  expect('customers listed with standard', html().includes('Bistro Pod Lipou') && html().includes('čaká na schválenie') && html().includes('Štandard 0 %'));
  await click('[data-link]', { link: 'l-1', status: 'approved' });
  await click('[data-link]', { link: 'l-3', rate: 'std' });
  await click('[data-link]', { link: 'l-3', rate: '0.5' });
  const patches = calls.filter((c) => c.method === 'PATCH' && c.path === '/rest/v1/customer_links').map((c) => c.body);
  expect('approve, standard and 50 %', JSON.stringify(patches) === JSON.stringify([{ status: 'approved' }, { discount_rate: null }, { discount_rate: 0.5 }]));
  expect('region explained', html().includes('vlastným autom'));
  await submit('inv', { email: 'novy@zakaznik.sk' });
  expect('customer invitation', rpcCalls('create_invitation')[0]?.body.p_kind === 'customer');
  expect('invite link shown', html().includes('#/pozvanka/tok123'));
  expect('invite can be shared to phone', html().includes('data-share=') && html().includes('https://wa.me/?text=') && html().includes('sms:?&amp;body=') || html().includes('sms:?&body='));
  await submit('inv', { email: '' });
  expect('customer invitation without e-mail', rpcCalls('create_invitation').at(-1)?.body.p_email === '');
  await go('#/admin/pomfy/prehlad', 'overview');
  expect('overview: periods, segments, top wines, pdf', html().includes('Aktuálny mesiac') && html().includes('Súkromné osoby') && html().includes('Najpredávanejšie vína') && html().includes('Frankovka') && html().includes('data-pdf'));
  expect('overview asks last 30 days', rpcCalls('sales_report').at(-1)?.body.p_from < rpcCalls('sales_report').at(-1)?.body.p_to);
  await go('#/admin/pomfy/prehlad?obdobie=rok&segment=p', 'overview year private');
  expect('year from 1 January', rpcCalls('sales_report').at(-1)?.body.p_from.endsWith('-01-01') && html().includes('class="chip is-on" href="#/admin/pomfy/prehlad?obdobie=rok&amp;segment=p"') || html().includes('obdobie=rok&segment=p'));
  await go('#/admin/pomfy/nastavenia', 'settings');
  expect('settings tabs', html().includes('Vinárstvo a tím') && html().includes('karta=rozvoz') && html().includes('karta=sklad'));
  expect('settings show team, shop link and code', html().includes('jan@x.sk') && html().includes('#/v/pomfy') && html().includes('value="VINO24"'));
  await submit('ws', { name: 'Vinárstvo Martin Pomfy', short_name: 'Pomfy', visibility: 'code', join_code: ' vino25 ', company_discount: '0.1', order_prefix: 'pmf', color_main: '#4a1626', color_accent: '#b08d57' });
  const wp = calls.filter((c) => c.method === 'PATCH' && c.path === '/rest/v1/wineries').at(-1)?.body;
  expect('winery settings saved upper-case', wp && wp.join_code === 'VINO25' && wp.order_prefix === 'PMF' && wp.company_discount === 0.1 && !('shipping' in wp));
  await submit('tinv', { email: 'jan@x.sk', role: 'staff' });
  expect('team invitation', rpcCalls('create_invitation').at(-1)?.body.p_kind === 'winery_admin');
  await click('[data-remove]', { remove: 'u-5' });
  expect('remove member', calls.some((c) => c.method === 'DELETE' && c.path === '/rest/v1/winery_members'));
  await go('#/admin/pomfy/nastavenia?karta=rozvoz', 'settings delivery');
  expect('settings: pickup hours and regions editor', html().includes('Osobný odber') && html().includes('Rozvoz po regiónoch') && html().includes('data-delregion="r-1"') && html().includes('8:00 – 11:00, 13:00 – 16:00'));
  await submit('dl', { shipping: '4,90', free_from: '70', cutoff_hour: '14' });
  const dp = calls.filter((c) => c.method === 'PATCH' && c.path === '/rest/v1/wineries').at(-1)?.body;
  expect('delivery saved in cents', dp && dp.shipping === 490 && dp.free_from === 7000 && dp.cutoff_hour === 14);
  await go('#/admin/pomfy/nastavenia?karta=sklad', 'settings wines');
  expect('wines tab: edit, add, import spec', html().includes('Pridať víno') && html().includes('Import z Excelu') && html().includes('<code>nazov</code>') && html().includes('data-template'));
  await submit('nwine', { name: 'Veltlínske zelené 2026', category: 'biele', price: '8,90', summary: '', image: '' });
  const nw = calls.filter((c) => c.method === 'POST' && c.path === '/rest/v1/wines').at(-1)?.body;
  expect('new wine', nw && nw.price === 890 && /^veltlinske-zelene-2026-/.test(nw.slug));
  const csv = new TextEncoder().encode('Názov;Farba;Cena;Sklad\r\nRizling rýnsky;biele;11,90;30\r\nMuškát žltý;biele;9,50;\r\nBez ceny;biele;;\r\n');
  const fileInput = { files: [{ name: 'vina.csv', arrayBuffer: async () => csv.buffer }], value: 'x' };
  await view.onchange({ target: { closest: (sel) => (sel === '[data-file]' ? fileInput : null) } });
  await settle();
  const prev = el('imp-preview').innerHTML;
  expect('import preview', prev.includes('1 nových · 1 na úpravu') && prev.includes('chýba') === false && prev.includes('nemá platnú cenu') && prev.includes('data-imp-go'));
  const before = calls.length;
  await click('[data-imp-go]', {});
  const after = calls.slice(before);
  expect('import updates existing, adds new and counts stock', after.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/wines' && c.body.price === 1190)
    && after.some((c) => c.method === 'POST' && c.path === '/rest/v1/wines' && c.body.name === 'Muškát žltý' && c.body.price === 950)
    && after.some((c) => c.path === '/rest/v1/rpc/record_stock' && c.body.p_kind === 'count' && c.body.p_qty === 30 && c.body.p_wine === 'v-1'));
  await go('#/platforma', 'platform');
  await submit('nw', { name: 'Vinárstvo Nová Hora', short: 'Nová Hora', prefix: 'NH', slug: 'nova-hora', email: 'owner@nh.sk' });
  expect('create winery', rpcCalls('create_winery')[0]?.body.p_slug === 'nova-hora');
  expect('platform lists wineries for owner invitation', html().includes('Pozvať ownera'));
}

if (failed) { console.log(`PLATFORM SMOKE FAIL (${failed})`); process.exit(1); }
console.log('PLATFORM SMOKE PASS');
