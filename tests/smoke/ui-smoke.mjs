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
  ? { type: 'company', name: 'Eva Nová', email: 'eva@firma.sk', companyName: 'Firma s.r.o.', ico: '36123456', dic: '2020123456', icDph: '' }
  : { type: 'person', name: 'Eva Nová', email: 'eva@x.sk' };
if (process.argv[2]) mem.set('pomfy.account', JSON.stringify(ACC));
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
if (!view.innerHTML.includes('class="line"')) { failed++; console.log('cart empty'); }
go('#/ucet');
go('#/ucet?dalej=objednavka');
go('#/objednavka');
console.log('  objednavka redirect ->', location.hash);
if (process.argv[2] === 'company' && !view.innerHTML.includes('Faktúra bude vystavená na <strong>Firma s.r.o.</strong>, IČO 36123456')) { failed++; console.log('missing invoice text'); }
if (process.argv[2] === 'company' && !view.innerHTML.includes('Na faktúru')) { failed++; console.log('missing invoice payment'); }
if (!process.argv[2] && location.hash !== '#/ucet?dalej=objednavka') { failed++; console.log('guest not sent to registration'); }
go('#/hotovo/PMF-123');
console.log(failed ? `FAILED ${failed}` : 'SMOKE PASS');
process.exit(failed ? 1 : 0);
