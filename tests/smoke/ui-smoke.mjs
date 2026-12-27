// Smoke: vyrenderuje obrazovky so zjednodušeným DOM, prejde celé toky a hľadá výnimky a "undefined"/"NaN" v HTML.
// Spustenie: node tests/smoke/ui-smoke.mjs [welcome|person|company|admin|nova]
import { readFileSync } from 'node:fs';

const MODE = process.argv[2] || 'person';
const els = new Map();
const el = (id) => {
  if (!els.has(id)) els.set(id, { id, innerHTML: '', textContent: '', hidden: false, disabled: false, onclick: null, onsubmit: null, onchange: null, oninput: null,
    classList: { add() {}, remove() {}, toggle() {} }, focus() {}, querySelectorAll: () => [], querySelector: () => null, remove() {} });
  return els.get(id);
};
const listeners = {};
globalThis.document = {
  getElementById: el, querySelectorAll: () => [], querySelector: () => null,
  body: { classList: { add() {}, remove() {} } }, documentElement: { style: { setProperty() {} } },
};
const SEARCH = { nova: '?vinarstvo=nova-hora', 'app-vinarstvo': '?app=vinarstvo', 'app-firma': '?app=firma', 'app-zakaznik': '?app=zakaznik' };
globalThis.location = { hash: '', protocol: 'http:', search: SEARCH[MODE] || '', reload() {}, set href(v) { this._href = v; } };
globalThis.window = { scrollTo() {}, addEventListener: (n, f) => { listeners[n] = f; } };
globalThis.FormData = class { constructor(f) { this.d = f.__data || {}; } entries() { return Object.entries(this.d); } get(k) { return this.d[k]; } };
const mem = new Map([['pomfy.age', 'true'], ['nova-hora.age', 'true']]);
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
globalThis.fetch = async (u) => {
  const text = readFileSync(new URL(`../../app/${u}`, import.meta.url), 'utf8');
  return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
};

const wid = MODE === 'nova' ? 'nova-hora' : 'pomfy';
const wineIds = readFileSync(new URL(`../../app/wineries/${wid}/Vina.csv`, import.meta.url), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split(',')[0]);
if (MODE === 'person' || MODE === 'nova') mem.set(`${wid}.mode`, '"person"');
if (MODE === 'company') mem.set('pomfy.mode', '"company"');
if (MODE === 'app-zakaznik') {
  mem.set('pomfy.zakaznik.age', 'true');
  mem.set('pomfy.zakaznik.account', JSON.stringify({ type: 'person', name: 'Eva Nová', email: 'eva@x.sk' }));
  mem.set('pomfy.zakaznik.cart', JSON.stringify({ [wineIds[5]]: 3 }));
  mem.set('pomfy.discounts', JSON.stringify({ 'mail:eva@x.sk': 0.2 }));
}
if (MODE === 'app-firma') mem.set('pomfy.discounts', JSON.stringify({ 'ico:12345678': 0.3 }));
if (MODE === 'person') {
  mem.set('pomfy.cart', JSON.stringify({ [wineIds[3]]: 2 }));
  mem.set('pomfy.account', JSON.stringify({ type: 'person', name: 'Eva Nová', email: 'eva@x.sk' }));
}

await import('../../app/js/app.js');
await new Promise((r) => setTimeout(r, 80));
const view = el('view');
let failed = 0;
const html = () => view.innerHTML;
const expect = (label, cond) => { if (!cond) { failed++; console.log('EXPECT FAILED', label); } };
const go = (hash, label = hash) => {
  location.hash = hash;
  try { listeners.hashchange(); } catch (e) { failed++; console.log('THROW', label, e.stack.split('\n').slice(0, 3).join(' | ')); return; }
  const bad = html().match(/.{40}(undefined|NaN|\[object).{20}/);
  if (bad) { failed++; console.log('BAD HTML', label, bad[0]); } else console.log('ok', label, html().length);
  if (process.env.SNAP) console.log('SNAP', label, html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 700));
};
const target = (sel, data = {}) => ({ closest: (s) => (s === sel ? { dataset: data, disabled: false, remove() {} } : null) });
const click = (sel, data) => view.onclick?.({ target: target(sel, data) });
const orders = () => JSON.parse(mem.get(`${wid}.orders`) || '[]');
const submit = (formId, data) => el(formId).onsubmit({ preventDefault() {}, target: { __data: data, querySelectorAll: () => Object.entries(data).filter(([k]) => k !== 'pay').map(([, v]) => ({ value: v, closest: () => ({ classList: { toggle() {} } }) })) } });

async function adminProcess(id, kind) {
  const find = () => orders().find((o) => o.id === id);
  go(`#/admin/obj/${id}`, 'admin detail');
  expect('admin detail has checklist', html().includes('class="checklist"') && html().includes('Pripraviť'));
  await click('[data-next]');
  expect('cannot mark ready before picking', find().status === 'new');
  for (const l of find().lines) await click('[data-pick]', { pick: String(l.id) });
  expect('picking moves to preparing', find().status === 'preparing');
  await click('[data-next]');
  expect('ready after picking all', find().status === 'ready');
  if (kind !== 'pickup') {
    await click('[data-next]');
    expect('shipped', find().status === 'shipped');
  }
}

if (MODE === 'welcome') {
  go('#/', 'welcome');
  expect('welcome shown', html().includes('Ako u nás nakupujete?') && html().includes('Vstup pre vinárstvo'));
  click('[data-mode]', { mode: 'company' });
  expect('company goes straight to order', location.hash === '#/firma');
  expect('demo company saved', JSON.parse(mem.get('pomfy.account')).companyName === 'Pomfy Demo s.r.o.');
  expect('demo order saved', orders().length === 1 && orders()[0].status === 'done');
}

if (MODE === 'company' || MODE === 'welcome') {
  go('#/firma', 'firma home');
  expect('firma home prefilled', html().includes('demo účet') && html().includes('naposledy 12 ks') && html().includes('Zopakovať'));
  go('#/firma/termin', 'booking');
  expect('booking delivery', html().includes('Kedy vám víno privezieme?') && html().includes('class="day is-on"'));
  click('[data-fulfil]', { fulfil: 'pickup' });
  expect('booking pickup', html().includes('Kedy si víno vyzdvihnete?') && html().includes('Pezinská 7'));
  click('[data-fulfil]', { fulfil: 'delivery' });
  click('[data-confirm]');
  expect('went to hotovo', location.hash.startsWith('#/hotovo/'));
  go(location.hash, 'hotovo firm');
  expect('confirmation text', html().includes('Zavezieme v stredu') && html().includes('Sledovať objednávku'));
  const id = orders()[0].id;
  go(`#/stav/${id}`, 'status page');
  expect('status timeline', html().includes('class="timeline"') && html().includes('Na ceste'));
  await adminProcess(id, 'delivery');
  go('#/firma', 'firma after shipped');
  expect('customer sees on-the-way banner', html().includes('Vaše víno je na ceste'));
  go('#/firma', 'firma again');
  expect('banner shown only once', !html().includes('class="notice"'));
  go('#/firma/rozvozy', 'company orders');
  expect('orders list', html().includes('Na ceste'));
  for (const w of wineIds) go(`#/vino/${w}`, `company detail ${w}`);
  go('#/obchod');
}

if (MODE === 'person') {
  go('#/');
  go('#/chut');
  for (const v of [0, 0, 2, 0]) view.onclick?.({ target: { closest: (s) => (s === '.option' ? { dataset: { i: String(v) } } : null) } });
  go('#/vysledok', 'vysledok');
  expect('results', html().includes('Toto ti bude chutiť'));
  go('#/obchod');
  go('#/obchod?farba=cervene&sladkost=semisweet', 'obchod empty combo');
  for (const w of wineIds) go(`#/vino/${w}`, `detail ${w}`);
  go('#/vino/neexistuje');
  go('#/kosik');
  expect('cart has line', html().includes('class="line"'));
  go('#/objednavka', 'checkout courier');
  expect('checkout offers pickup', html().includes('Osobný odber'));
  submit('co', { street: 'Kvetná 2', zip: '91701', city: 'Trnava', phone: '0900111222', pay: 'card' });
  expect('courier order placed', orders().length === 1 && orders()[0].fulfilment.type === 'courier');
  go(location.hash, 'hotovo courier');
  expect('courier text', html().includes('Kuriér doručí'));
  go(`#/vino/${wineIds[1]}`);
  click('[data-add]');
  go('#/objednavka', 'checkout pickup');
  click('[data-fulfil]', { fulfil: 'pickup' });
  expect('pickup days', html().includes('class="day is-on"') && html().includes('Pezinská 7'));
  submit('co', { phone: '0900111222', pay: 'cod' });
  expect('pickup order placed', orders()[0].fulfilment.type === 'pickup' && orders()[0].totals.shipping === 0);
  const pid = orders()[0].id;
  await adminProcess(pid, 'pickup');
  go('#/', 'home after ready');
  expect('pickup-ready banner', html().includes('pripravené na vyzdvihnutie'));
  go('#/ucet');
  expect('my orders listed', html().includes('Moje objednávky') && html().includes(pid));
}

if (MODE === 'admin') {
  go('#/admin', 'admin empty');
  expect('admin empty state', html().includes('Žiadne aktívne objednávky'));
  click('[data-demo]');
  expect('demo inbox added', orders().length === 3);
  go('#/admin', 'admin list');
  expect('admin list', html().includes('Bistro Pod Lipou') && html().includes('Osobný odber') && html().includes('Kuriér'));
  go('#/admin?filter=new', 'admin filter');
  go('#/admin/priprava', 'pick list');
  expect('pick list totals', html().includes('class="prep"'));
  go('#/admin/data', 'data screen');
  expect('data screen', html().includes('Zabudované dáta') && html().includes('Tabuľka je bez chýb') && html().includes('pomfy-tabulka.xlsx'));
  for (const o of orders()) await adminProcess(o.id, o.fulfilment.type === 'pickup' ? 'pickup' : 'x');
  go('#/admin?filter=done', 'admin done filter');
}

if (MODE === 'nova') {
  go('#/', 'nova welcome');
  expect('nova branding', html().includes('Nová Hora'));
  go('#/obchod');
  expect('svg bottle placeholder', html().includes('data:image/svg+xml'));
  for (const w of wineIds) go(`#/vino/${w}`, `nova detail ${w}`);
  go('#/kosik');
}

if (MODE === 'app-vinarstvo') {
  go('#/', 'admin app root');
  expect('admin app redirects to admin', location.hash === '#/admin');
  go('#/admin');
  expect('admin app has no Appka tab', !el('tabs').innerHTML.includes('Appka') && el('tabs').innerHTML.includes('Odberatelia'));
  go('#/admin/prehlad', 'overview empty');
  expect('overview empty', html().includes('<strong>0</strong>') && html().includes('Po dňoch'));
  go('#/admin/odberatelia', 'customers empty');
  expect('customers empty state', html().includes('Zatiaľ žiadni odberatelia'));
  go('#/admin');
  click('[data-demo]');
  go('#/admin/odberatelia', 'customers');
  expect('customers listed', html().includes('Bistro Pod Lipou') && html().includes('Eva Nováková') && html().includes('Štandard 0 %'));
  go('#/admin/prehlad', 'overview');
  expect('overview tab active', el('tabs').innerHTML.includes('Prehľad'));
  // ukážkové: 2 objednávky dnes, 1 včera
  expect('overview shows today', html().includes('objednávok dnes') && html().includes('<strong>2</strong>') && html().includes('3 obj.') && html().includes('Včera'));
  go('#/admin/odberatelia', 'customers again');
  click('[data-rate]', { key: 'ico:87654321', rate: '0.25' });
  expect('discount saved', JSON.parse(mem.get('pomfy.discounts'))['ico:87654321'] === 0.25);
  expect('discount shown', html().includes('−25 %'));
  click('[data-rate]', { key: 'ico:87654321', rate: 'std' });
  expect('discount reset', !('ico:87654321' in JSON.parse(mem.get('pomfy.discounts'))));
  click('[data-rate]', { key: 'mail:eva@example.sk', rate: '0.5' });
  expect('person discount', JSON.parse(mem.get('pomfy.discounts'))['mail:eva@example.sk'] === 0.5);
}

if (MODE === 'app-firma') {
  go('#/', 'firma app root');
  expect('firma app opens order without welcome', html().includes('Firemná objednávka') && html().includes('Vaša zľava 30 %'));
  go('#/ucet');
  expect('no role switch in firma app', !html().includes('Nakupovať pre seba') && !html().includes('Vstup pre vinárstvo'));
  go('#/firma/termin');
  expect('discount line in booking', html().includes('Vaša zľava 30 %'));
  click('[data-confirm]');
  expect('order carries 30 %', orders()[0].totals.discountRate === 0.3 && orders()[0].totals.discount > 0);
  expect('personal state is scoped', mem.has('pomfy.firma.account') && !mem.has('pomfy.account'));
}

if (MODE === 'app-zakaznik') {
  go('#/', 'zakaznik app root');
  expect('zakaznik app skips welcome', html().includes('Na čo máš dnes chuť?') && !html().includes('Nakupujete pre firmu?'));
  expect('discount hint on home', html().includes('Vaša zľava 20 %'));
  go('#/kosik');
  expect('discount line in cart', html().includes('Vaša zľava 20 %') && html().includes('sum__disc'));
  go('#/objednavka');
  submit('co', { street: 'Kvetná 2', zip: '91701', city: 'Trnava', phone: '0900111222', pay: 'card' });
  expect('person order carries 20 %', orders()[0].totals.discountRate === 0.2);
  go(location.hash);
  go('#/ucet');
  expect('my order in account', html().includes(orders()[0].id));
}

console.log(failed ? `FAILED ${failed}` : 'SMOKE PASS');
process.exit(failed ? 1 : 0);
