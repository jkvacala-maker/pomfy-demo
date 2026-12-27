// Smoke: vyrenderuje každú obrazovku so zjednodušeným DOM a hľadá výnimky a "undefined" v HTML.
import { readFileSync } from 'node:fs';

const els = new Map();
const el = (id) => {
  if (!els.has(id)) els.set(id, { id, innerHTML: '', textContent: '', hidden: false, onclick: null, onsubmit: null, onchange: null,
    classList: { add() {}, remove() {}, toggle() {} }, focus() {}, querySelectorAll: () => [] });
  return els.get(id);
};
const listeners = {};
globalThis.document = { getElementById: el, querySelectorAll: () => [], body: { classList: { add() {}, remove() {} } } };
globalThis.location = { hash: '', protocol: 'http:' };
globalThis.window = { scrollTo() {}, addEventListener: (n, f) => { listeners[n] = f; } };
const mem = new Map([['pomfy.age', 'true'], ['pomfy.cart', JSON.stringify({ 3853: 2, 999: 1 })]]);
const ACC = process.argv[2] === 'company'
  ? { type: 'company', name: 'Eva Nová', email: 'eva@firma.sk', companyName: 'Firma s.r.o.', ico: '36123456', dic: '2020123456', icDph: '', address: 'Hlavná 1', city: 'Pezinok', region: 'male-karpaty' }
  : { type: 'person', name: 'Eva Nová', email: 'eva@x.sk' };
if (process.argv[2]) mem.set('pomfy.account', JSON.stringify(ACC));
const MODE = process.argv[2] === 'company' ? 'company' : process.argv[2] === 'welcome' ? null : 'person';
if (MODE) mem.set('pomfy.mode', JSON.stringify(MODE));
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
globalThis.fetch = async (u) => ({ json: async () => JSON.parse(readFileSync(new URL(`../../app/${u}`, import.meta.url), 'utf8')) });

await import('../../app/js/app.js');
await new Promise((r) => setTimeout(r, 50));
const products = JSON.parse(readFileSync(new URL('../../app/data/products.json', import.meta.url), 'utf8'));
const view = el('view');
let failed = 0;
const go = (hash, label = hash) => {
  location.hash = hash;
  try { listeners.hashchange(); } catch (e) { failed++; console.log('THROW', label, e.message); return; }
  if (/undefined|NaN|\[object/.test(view.innerHTML)) { failed++; console.log('BAD HTML', label, view.innerHTML.match(/.{40}(undefined|NaN|\[object).{20}/)?.[0]); }
  else console.log('ok', label, view.innerHTML.length);
};
const click = (sel) => view.onclick?.({ target: { closest: (s) => (s === sel.s ? sel.el : null) } });
const expect = (label, cond) => { if (!cond) { failed++; console.log('EXPECT FAILED', label); } };

if (MODE === null) {
  go('#/', 'welcome');
  expect('welcome shown', view.innerHTML.includes('Ako u nás nakupujete?'));
  click({ s: '[data-mode]', el: { dataset: { mode: 'company' } } });
  expect('company goes straight to order', location.hash === '#/firma');
  expect('demo company saved', JSON.parse(mem.get('pomfy.account')).companyName === 'Pomfy Demo s.r.o.');
  expect('demo order saved', JSON.parse(mem.get('pomfy.orders')).length === 1);
  go('#/firma', 'demo firma home');
  expect('demo home prefilled', view.innerHTML.includes('demo účet') && view.innerHTML.includes('naposledy 12 ks') && view.innerHTML.includes('Zopakovať'));
  go('#/firma/termin', 'demo booking');
  expect('demo booking to Vinosady', view.innerHTML.includes('Pezinská 7, Vinosady'));
  go('#/ucet', 'demo account');
  expect('demo account label', view.innerHTML.includes('Ukážkový firemný účet'));
  console.log(failed ? `FAILED ${failed}` : 'SMOKE PASS');
  process.exit(failed ? 1 : 0);
}

if (MODE === 'company') {
  go('#/', 'company root -> firma');
  expect('firma home', view.innerHTML.includes('Firemná objednávka') && view.innerHTML.includes('bez DPH'));
  expect('first order hint', view.innerHTML.includes('Prvá objednávka'));
  const id = String(products[1].id);
  click({ s: '[data-step]', el: { dataset: { id, step: '1' } } });
  click({ s: '[data-step]', el: { dataset: { id, step: '1' } } });
  view.oninput({ target: { dataset: { qty: String(products[3].id) }, value: 'abc', closest: () => null } });
  view.oninput({ target: { dataset: { qty: String(products[4].id) }, value: '7', closest: () => null } });
  expect('bar shows 19 bottles', el('obBottles').textContent === '19 fliaš');
  go('#/firma/termin');
  expect('booking shows days', view.innerHTML.includes('class="day is-on"') && view.innerHTML.includes('Kedy vám víno privezieme?'));
  expect('booking has only Wednesdays for male-karpaty', !/<small>(po|ut|št|pi)<\/small><strong>/.test(view.innerHTML));
  click({ s: '[data-confirm]', el: {} });
  expect('went to hotovo', location.hash.startsWith('#/firma/hotovo/'));
  go(location.hash, 'hotovo');
  expect('confirmation text', view.innerHTML.includes('Zavezieme v stredu') && view.innerHTML.includes('Hlavná 1, Pezinok'));
  expect('order saved', JSON.parse(mem.get('pomfy.orders')).length === 1);
  go('#/firma/rozvozy');
  expect('delivery listed', view.innerHTML.includes('Naplánované'));
  click({ s: '[data-again]', el: { dataset: { again: JSON.parse(mem.get('pomfy.orders'))[0].id } } });
  go('#/firma', 'firma after repeat');
  expect('prefilled from last order', view.innerHTML.includes('naposledy 12 ks') && view.innerHTML.includes('Vaše vína'));
  go('#/kosik', 'company kosik -> firma');
  expect('kosik redirects to firma', view.innerHTML.includes('Firemná objednávka'));
}

go('#/');
go('#/chut');
for (const v of [0, 0, 2, 0]) click({ s: '.option', el: { dataset: { i: String(v) } } });
go('#/vysledok', 'vysledok after quiz');
go('#/obchod');
go('#/obchod?farba=cervene&sladkost=semisweet', 'obchod empty combo');
go('#/obchod?farba=biele&zoradit=cena-desc');
for (const p of products) go(`#/vino/${p.slug}`);
go('#/vino/neexistuje');
go('#/kosik');
if (MODE !== 'company' && !view.innerHTML.includes('class="line"')) { failed++; console.log('cart empty'); }
go('#/ucet');
go('#/ucet?dalej=objednavka');
go('#/objednavka');
console.log('  objednavka redirect ->', location.hash);
if (!process.argv[2] && location.hash !== '#/ucet?dalej=objednavka') { failed++; console.log('guest not sent to registration'); }
go('#/hotovo/PMF-123');
console.log(failed ? `FAILED ${failed}` : 'SMOKE PASS');
process.exit(failed ? 1 : 0);
