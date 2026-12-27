// Vínna appka (ukážka): hash router a zákaznícke obrazovky. Admin vinárstva je v admin.js.
import { QUESTIONS, recommend } from './recommend.js';
import { cartTotals, configurePricing, customerKey, discountRate, formatPrice, isCompany, pricing, unitPrice, validateAccount, VAT_RATE } from './shop.js';
import { loadState, saveState } from './store.js';
import { deliverySlots, formatDay, formatWhen, isoDate, pickupSlots, regionOf } from './delivery.js';
import { CARTON, clampQty, netPrice, orderTotals, prefill, servingTemp, step } from './b2b.js';
import { createOrder, isOpen, makeOrderId, notificationFor, statusLabel } from './orders.js';
import { loadWinery, pickWineryId } from './winery.js';
import { demoCompany, demoHistory } from './demo.js';
import { renderAdmin } from './admin.js';

const view = document.getElementById('view');
let wineryId = 'pomfy';
let index = [];
let state = loadState('pomfy');
let W = { wines: [], taste: {}, regions: [], pickup: [], settings: {}, errors: [] };
let wines = [];
let taste = {};
const quiz = { step: 0, answers: {} };
let accountDraft = null;
let b2bDraft = null; // rozpracovaná firemná objednávka {id: qty}
let booking = null; // {type:'delivery'|'pickup', date, window}
let personFulfil = 'courier';
let personPickupDate = null;
let activeTab = 'home';
const companyMode = () => state.mode === 'company';
// Tri samostatné „appky“ nad tými istými dátami: ?app=zakaznik | firma | vinarstvo (bez parametra = všetko v jednom)
const APP = ['zakaznik', 'firma', 'vinarstvo'].includes(new URLSearchParams(location.search).get('app')) ? new URLSearchParams(location.search).get('app') : null;
const SCOPE = APP && APP !== 'vinarstvo' ? APP : '';
const myRate = () => discountRate(state.account, state.discounts);
const ratePct = (r) => Math.round(r * 100);
function appUrl(app) {
  const q = new URLSearchParams();
  if (wineryId !== 'pomfy') q.set('vinarstvo', wineryId);
  if (app) q.set('app', app);
  const qs = q.toString();
  return qs ? `?${qs}` : './';
}

const CATS = [
  { id: 'biele', label: 'Biele', emoji: '🥂' },
  { id: 'cervene', label: 'Červené', emoji: '🍷' },
  { id: 'ruzove', label: 'Ružové', emoji: '🌸' },
  { id: 'sumive', label: 'Perlivé', emoji: '✨' },
];
const SWEET = { dry: 'Suché', offdry: 'Polosuché', semisweet: 'Polosladké' };
const COLOR = { white: 'Biele', red: 'Červené', rose: 'Ružové', sparkling: 'Perlivé' };
const BODY = { 1: 'Ľahké', 2: 'Stredné', 3: 'Plné' };
const FOOD = { ryba: 'ryba', hydina: 'hydina', maso: 'mäso', syry: 'syry', zelenina: 'zelenina', dezert: 'dezert' };
const DAY_SHORT = ['ne', 'po', 'ut', 'st', 'št', 'pi', 'so'];
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'máj', 'jún', 'júl', 'aug', 'sep', 'okt', 'nov', 'dec'];
const FULFIL_ICON = { delivery: '🚚', courier: '📦', pickup: '🏠' };

// ---------- pomocníci ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shortName = (name) => String(name).replace(/\s*0,75\s*l?$/i, '').replace(/\s+(suché|polosuché|polosladké|suche)$/i, '').replace(/,\s*$/, '').trim();
const bySlug = (slug) => wines.find((w) => w.slug === slug);
const save = () => { saveState(state, wineryId, SCOPE); updateChrome(); };
const bottlesText = (n) => `${n} ${n === 1 ? 'fľaša' : n >= 2 && n <= 4 ? 'fľaše' : 'fliaš'}`;
const pct = () => Math.round(pricing.companyDiscount * 100);
const myOrders = () => (state.account ? state.orders.filter((o) => customerKey(o.customer) === customerKey(state.account)) : []);

const BOTTLE = { white: '#e6d690', red: '#5c1424', rose: '#eba3ad', sparkling: '#efe2a4' };
function imgOf(w) {
  if (w.image) return w.image;
  const c = BOTTLE[taste[w.slug]?.color] || '#cdbb8a';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 200"><path d="M24 6h12v44c0 10 14 18 14 38v100c0 5-3 8-8 8H18c-5 0-8-3-8-8V88c0-20 14-28 14-38z" fill="#2f3b2c"/><path d="M12 110h36v56H12z" fill="${c}"/><rect x="15" y="122" width="30" height="20" rx="2" fill="#fffdf6" opacity=".9"/><rect x="23" y="2" width="14" height="10" rx="2" fill="#7a2b2b"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('is-on'), 2600);
}

function addToCart(id, qty = 1) {
  state.cart[id] = (state.cart[id] || 0) + qty;
  save();
  toast('Pridané do košíka 🍷');
}

function priceHtml(wine) {
  if (companyMode() && isCompany(state.account)) return `<span class="price">${formatPrice(netPrice(wine, state.account, myRate()))} <small>bez DPH</small></span>`;
  const unit = unitPrice(wine, state.account, myRate());
  const was = Math.max(wine.regularPrice, wine.price);
  return `<span class="price">${formatPrice(unit)}${was > unit ? `<s>${formatPrice(was)}</s>` : ''}</span>`;
}

/** Systémová notifikácia (ak ju zákazník povolil) + záznam, aby ju zákazník videl aj v appke. */
async function notify(order) {
  const n = notificationFor(order, W.settings, new Date());
  if (!n) return null;
  try {
    if ('Notification' in globalThis && Notification.permission === 'granted' && navigator.serviceWorker) {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(n.title, { body: n.body, icon: 'img/icon-192.png', tag: order.id, data: { url: `#/stav/${order.id}` } });
    }
  } catch { /* notifikácie nie sú k dispozícii, ostáva banner v appke */ }
  return n;
}

// ---------- vzhľad vinárstva ----------
function applyBranding() {
  const s = W.settings;
  const root = document.documentElement.style;
  root.setProperty('--wine', s.colorMain);
  root.setProperty('--gold', s.colorAccent);
  document.title = `${s.shortName} – víno podľa tvojej chuti`;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.colorMain);
  const logo = document.getElementById('logo');
  if (logo) logo.innerHTML = s.logo ? `<img src="${esc(s.logo)}" alt="${esc(s.shortName)}">` : `<span class="top__name">${esc(s.shortName)}</span>`;
}
const logoHtml = () => (W.settings.logo ? `<img src="${esc(W.settings.logo)}" alt="${esc(W.settings.shortName)}">` : `<div class="age__name">${esc(W.settings.shortName)}</div>`);

const TABS = {
  person: [['home', '#/', '🏠', 'Domov'], ['chut', '#/chut', '✨', 'Chuť'], ['obchod', '#/obchod', '🍇', 'Obchod'], ['kosik', '#/kosik', '🛒', 'Košík'], ['ucet', '#/ucet', '👤', 'Účet']],
  company: [['firma', '#/firma', '📋', 'Objednať'], ['obchod', '#/obchod', '🍇', 'Vína'], ['rozvozy', '#/firma/rozvozy', '🚚', 'Objednávky'], ['ucet', '#/ucet', '🏢', 'Účet']],
  admin: [['admin', '#/admin', '📥', 'Objednávky'], ['prehlad', '#/admin/prehlad', '📊', 'Prehľad'], ['priprava', '#/admin/priprava', '🧺', 'Príprava'], ['odberatelia', '#/admin/odberatelia', '👥', 'Odberatelia'], ['data', '#/admin/data', '🗂️', 'Dáta'], ['appka', '#/', '↩️', 'Appka']],
};
let tabSet = 'person';

function updateChrome() {
  const tabs = TABS[tabSet].filter(([id]) => !(APP && id === 'appka'));
  const nav = document.getElementById('tabs');
  nav.innerHTML = tabs.map(([id, href, icon, label]) =>
    `<a href="${href}" data-tab="${id}" class="${id === activeTab ? 'is-active' : ''}"><span>${icon}${id === 'kosik' ? '<b id="cartCount" hidden></b>' : ''}${id === 'admin' ? '<b id="adminCount" hidden></b>' : ''}</span>${label}</a>`).join('');
  nav.classList.toggle('is-4', tabs.length === 4);
  nav.classList.toggle('is-5', tabs.length === 5);
  nav.classList.toggle('is-6', tabs.length === 6);
  const count = Object.values(state.cart).reduce((a, b) => a + b, 0);
  const badge = document.getElementById('cartCount');
  if (badge) { badge.hidden = count === 0; badge.textContent = count; }
  const fresh = state.orders.filter((o) => o.status === 'new').length;
  const ab = document.getElementById('adminCount');
  if (ab) { ab.hidden = fresh === 0; ab.textContent = fresh; }
  const cb = document.getElementById('companyBadge');
  cb.hidden = tabSet === 'person' && !isCompany(state.account);
  cb.textContent = tabSet === 'admin' ? 'Admin' : 'Firma';
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(query) };
}

/** Správy zákazníkovi o jeho objednávkach (víno na ceste, pripravené na odber…). */
function bannerHtml() {
  const pending = myOrders().filter((o) => o.seen !== o.status && notificationFor(o, W.settings, new Date()));
  if (!pending.length) return '';
  const html = pending.map((o) => {
    const n = notificationFor(o, W.settings, new Date());
    return `<a class="notice" href="#/stav/${esc(o.id)}"><strong>${esc(n.title)}</strong><span>${esc(n.body)}</span></a>`;
  }).join('');
  for (const o of pending) o.seen = o.status;
  saveState(state, wineryId, SCOPE);
  return html;
}

// ---------- obrazovky: vstup ----------
function ageGate() {
  document.body.classList.add('no-tabs');
  view.innerHTML = `
    <section class="age">
      ${logoHtml()}
      <h1>Vitaj vo vinárstve ${esc(W.settings.shortName)}</h1>
      <p>Víno predávame len dospelým. Máš viac ako 18 rokov?</p>
      <div class="row">
        <button class="btn btn--ghost" data-age="no">Nie</button>
        <button class="btn btn--gold" data-age="yes">Áno, mám 18+</button>
      </div>
      <p id="ageNo" hidden>Ďakujeme za úprimnosť. Vráť sa, keď budeš mať 18 rokov. 🍇</p>
    </section>`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-age]');
    if (!b) return;
    if (b.dataset.age === 'yes') { state.age = true; save(); route(); }
    else document.getElementById('ageNo').hidden = false;
  };
}

function welcome() {
  document.body.classList.add('no-tabs');
  view.innerHTML = `
    <section class="age welcome">
      ${logoHtml()}
      <h1>Ako u nás nakupujete?</h1>
      <button class="choice" data-mode="person">
        <span class="choice__icon">🍷</span>
        <span><strong>Pre seba</strong><small>Víno domov alebo na vyzdvihnutie, sprievodca chuťou</small></span>
      </button>
      <button class="choice" data-mode="company">
        <span class="choice__icon">🏪</span>
        <span><strong>Pre firmu</strong><small>Reštaurácia, vinotéka, hotel. Ceny bez DPH, rozvoz naším autom</small></span>
      </button>
      <a class="welcome__admin" href="#/admin">Vstup pre vinárstvo →</a>
    </section>`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    state.mode = b.dataset.mode;
    if (companyMode()) enterDemoCompany();
    save();
    go(companyMode() ? '#/firma' : '#/');
  };
}

// ---------- súkromná osoba ----------
function home() {
  const greeting = state.account ? `Ahoj, ${esc(state.account.name.split(' ')[0])}!` : 'Dobrý deň!';
  const cats = CATS.map((c) => ({ ...c, list: wines.filter((w) => w.category === c.id) })).filter((c) => c.list.length);
  const open = myOrders().filter(isOpen);
  view.innerHTML = `
    ${bannerHtml()}
    <section class="hero">
      <div class="eyebrow">${greeting}</div>
      <h1>Na čo máš dnes chuť?</h1>
      <p>Štyri ťuknutia a odporučíme ti víno z vinárstva ${esc(W.settings.shortName)}.</p>
      <a class="btn btn--gold" href="#/chut">Nájdi moje víno →</a>
    </section>
    ${open.length ? `<a class="box track" href="#/stav/${esc(open[0].id)}"><span>${FULFIL_ICON[open[0].fulfilment.type]}</span><span><strong>Objednávka ${esc(open[0].id)}</strong><small>${esc(statusLabel(open[0]))}</small></span><span>→</span></a>` : ''}
    <h2>Naše vína</h2>
    <div class="cats">
      ${cats.map((c) => `<a class="cat" href="#/obchod?farba=${c.id}"><span>${c.emoji}</span><strong>${c.label}</strong><small>${esc(c.list.slice(0, 2).map((w) => shortName(w.name).replace(/\s\d{4}.*$/, '')).join(', '))}</small></a>`).join('')}
    </div>
    ${myRate() ? `<div class="hint hint--gold">Vaša zľava ${ratePct(myRate())} % sa uplatní automaticky v košíku.</div>` : ''}
    ${APP ? '' : `<a class="box" href="#/vitaj" style="display:block;text-decoration:none;color:inherit"><strong>Nakupujete pre firmu?</strong><p>${pct() ? `Firemné ceny −${pct()} %, faktúra` : 'Objednávky po kartónoch, faktúra na IČO'} a rozvoz naším autom. →</p></a>`}
    ${W.settings.about ? `<div class="story"><div class="eyebrow">${esc(W.settings.name)}</div><p>${esc(W.settings.about)}</p></div>` : ''}`;
}

function quizStep() {
  const q = QUESTIONS[quiz.step];
  const many = q.options.length > 6;
  view.innerHTML = `
    <div class="quiz__progress">${QUESTIONS.map((_, i) => `<i class="${i <= quiz.step ? 'on' : ''}"></i>`).join('')}</div>
    <div class="quiz__step">Otázka ${quiz.step + 1} zo ${QUESTIONS.length}</div>
    <h1>${q.title}</h1>
    <div class="options ${many ? 'options--many' : ''}">
      ${q.options.map((o, i) => `<button class="option ${quiz.answers[q.id] === o.value ? 'is-picked' : ''}" data-i="${i}"><span>${o.emoji}</span>${o.label}</button>`).join('')}
    </div>
    ${quiz.step > 0 ? '<button class="link" data-back>← Späť</button>' : ''}`;
  view.onclick = (e) => {
    if (e.target.closest('[data-back]')) { quiz.step -= 1; quizStep(); return; }
    const b = e.target.closest('.option');
    if (!b) return;
    quiz.answers[q.id] = q.options[Number(b.dataset.i)].value;
    if (quiz.step < QUESTIONS.length - 1) { quiz.step += 1; quizStep(); window.scrollTo(0, 0); }
    else go('#/vysledok');
  };
}

function results() {
  if (QUESTIONS.some((q) => !(q.id in quiz.answers))) { go('#/chut'); return; }
  const picks = recommend(wines, taste, quiz.answers);
  const label = ['Najlepšia zhoda', 'Druhá voľba', 'Tretia voľba'];
  view.innerHTML = `
    <div class="eyebrow">Tvoj výber na dnes</div>
    <h1>Toto ti bude chutiť</h1>
    ${picks.map((p, i) => `
      <article class="pick ${i === 0 ? 'pick--top' : ''}">
        <a class="pick__img" href="#/vino/${p.wine.slug}"><img src="${esc(imgOf(p.wine))}" alt="" loading="lazy"></a>
        <div>
          <div class="pick__rank">${label[i]}</div>
          <h3><a href="#/vino/${p.wine.slug}">${esc(shortName(p.wine.name))}</a></h3>
          ${p.reasons.length ? `<ul class="reasons">${p.reasons.map((r) => `<li>✓ ${esc(r)}</li>`).join('')}</ul>` : ''}
          <p class="note">${esc(taste[p.wine.slug].note)}</p>
          <div class="row">${priceHtml(p.wine)}<button class="btn" data-add="${esc(p.wine.id)}">${companyMode() ? '+ kartón' : 'Do košíka'}</button></div>
        </div>
      </article>`).join('')}
    <button class="btn btn--ghost btn--block" data-again>Skúsiť znova</button>
    <p class="demo-note">Odporúčanie vychádza z chuťového profilu vína: farba, sladkosť, telo a párovanie s jedlom.</p>`;
  view.onclick = (e) => {
    const add = e.target.closest('[data-add]');
    if (add) (companyMode() ? addToOrder(add.dataset.add, CARTON) : addToCart(add.dataset.add));
    if (e.target.closest('[data-again]')) { quiz.step = 0; quiz.answers = {}; go('#/chut'); }
  };
}

function shop(params) {
  const farba = params.get('farba') || '';
  const sladkost = params.get('sladkost') || '';
  const sort = params.get('zoradit') || 'cena';
  let list = wines.filter((w) => (!farba || w.category === farba) && (!sladkost || taste[w.slug]?.sweetness === sladkost));
  list = [...list].sort((a, b) => (sort === 'cena-desc' ? b.price - a.price : a.price - b.price));
  const link = (k, v) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v); else p.delete(k);
    const q = p.toString();
    return `#/obchod${q ? `?${q}` : ''}`;
  };
  const cats = CATS.filter((c) => wines.some((w) => w.category === c.id));
  view.innerHTML = `
    <h1>${companyMode() ? 'Vína' : 'Obchod'}</h1>
    <div class="chips">
      <a class="chip ${!farba ? 'is-on' : ''}" href="${link('farba', '')}">Všetky</a>
      ${cats.map((c) => `<a class="chip ${farba === c.id ? 'is-on' : ''}" href="${link('farba', c.id)}">${c.emoji} ${c.label}</a>`).join('')}
    </div>
    <div class="chips">
      ${Object.entries(SWEET).map(([k, v]) => `<a class="chip ${sladkost === k ? 'is-on' : ''}" href="${link('sladkost', sladkost === k ? '' : k)}">${v}</a>`).join('')}
    </div>
    <div class="toolbar">
      <span>${list.length} ${list.length === 1 ? 'víno' : list.length < 5 && list.length > 0 ? 'vína' : 'vín'}</span>
      <select id="sort" aria-label="Zoradiť">
        <option value="cena" ${sort === 'cena' ? 'selected' : ''}>Od najlacnejšieho</option>
        <option value="cena-desc" ${sort === 'cena-desc' ? 'selected' : ''}>Od najdrahšieho</option>
      </select>
    </div>
    ${list.length ? `<div class="grid">${list.map(card).join('')}</div>`
      : '<div class="empty"><span>🍇</span>Takú kombináciu momentálne nemáme.<br><a href="#/obchod">Zobraziť všetky vína</a></div>'}`;
  document.getElementById('sort').onchange = (e) => { go(link('zoradit', e.target.value)); };
}

function card(w) {
  const t = taste[w.slug];
  const sold = w.inStock === false;
  const sale = w.regularPrice > w.price;
  return `
    <a class="card" href="#/vino/${w.slug}">
      <div class="card__img">
        <img src="${esc(imgOf(w))}" alt="" loading="lazy">
        ${sold ? '<span class="tag tag--sold">Vypredané</span>' : sale ? `<span class="tag">−${Math.round((1 - w.price / w.regularPrice) * 100)} %</span>` : ''}
      </div>
      <div class="card__body">
        <div class="card__name">${esc(shortName(w.name))}</div>
        <div class="card__meta">${t ? `${COLOR[t.color]} · ${SWEET[t.sweetness]}` : ''}</div>
        ${priceHtml(w)}
      </div>
    </a>`;
}

function detail(slug) {
  const w = bySlug(slug);
  if (!w) { view.innerHTML = '<div class="empty"><span>🍾</span>Toto víno sme nenašli.<br><a href="#/obchod">Späť do obchodu</a></div>'; return; }
  const t = taste[w.slug];
  const sold = w.inStock === false;
  let qty = companyMode() ? CARTON : 1;
  const dots = (n) => `<span class="dots">${'●'.repeat(n)}<i>${'●'.repeat(3 - n)}</i></span>`;
  view.innerHTML = `
    <a class="back" href="#/obchod">← ${companyMode() ? 'Vína' : 'Obchod'}</a>
    <div class="detail">
      <div class="detail__img"><img src="${esc(imgOf(w))}" alt="${esc(w.name)}"></div>
      <h1>${esc(shortName(w.name))}</h1>
      ${priceHtml(w)} <small style="color:var(--muted)">· 0,75 l</small>
      ${myRate() && !companyMode() ? `<div class="hint hint--gold">Vaša zľava −${ratePct(myRate())} % sa uplatní v košíku</div>` : ''}
      ${t ? `<p style="margin-top:12px">${esc(t.note)}</p>
      <dl class="profile">
        <dt>Farba</dt><dd>${COLOR[t.color]}</dd>
        <dt>Sladkosť</dt><dd>${SWEET[t.sweetness]}</dd>
        <dt>Telo</dt><dd>${dots(t.body)} ${BODY[t.body]}</dd>
        ${t.foods.length ? `<dt>Hodí sa k</dt><dd>${t.foods.map((f) => FOOD[f]).join(', ')}</dd>` : ''}
        <dt>Podávať</dt><dd>${servingTemp(t)}</dd>
      </dl>` : ''}
      ${sold ? '<div class="hint hint--gold">Momentálne vypredané. Opýtajte sa nás na ďalší ročník.</div>' : `
      <div class="buy">
        <div class="qty"><button data-q="-1" aria-label="Menej">−</button><output id="qty">${qty}</output><button data-q="1" aria-label="Viac">+</button></div>
        <button class="btn" data-add>${companyMode() ? 'Pridať do objednávky' : 'Do košíka'}</button>
      </div>`}
      ${companyMode() && t ? `<div class="hint hint--gold">Predaj po kartónoch (${CARTON} fliaš)</div>` : ''}
      ${w.description ? `<details class="desc" open><summary>O víne</summary><p>${esc(w.description)}</p></details>` : ''}
    </div>`;
  view.onclick = (e) => {
    const q = e.target.closest('[data-q]');
    if (q) {
      qty = companyMode() ? Math.max(CARTON, step(qty, Number(q.dataset.q))) : Math.max(1, Math.min(48, qty + Number(q.dataset.q)));
      document.getElementById('qty').textContent = qty;
    }
    if (e.target.closest('[data-add]')) (companyMode() ? addToOrder(w.id, qty) : addToCart(w.id, qty));
  };
}

function cart() {
  const t = cartTotals(state.cart, wines, state.account, myRate());
  if (!t.lines.length) {
    view.innerHTML = '<h1>Košík</h1><div class="empty"><span>🛒</span>Košík je prázdny.<br><br><a class="btn" href="#/chut">Nájdi víno podľa chuti</a></div>';
    return;
  }
  const missing = pricing.freeFrom - t.goods;
  view.innerHTML = `
    <h1>Košík</h1>
    ${t.lines.map((l) => `
      <div class="line">
        <img src="${esc(imgOf(l.wine))}" alt="">
        <div>
          <div class="line__name">${esc(shortName(l.wine.name))}</div>
          <small>${formatPrice(l.unit)} / ks</small>
          <div class="qty"><button data-id="${esc(l.wine.id)}" data-q="-1" aria-label="Menej">−</button><output>${l.qty}</output><button data-id="${esc(l.wine.id)}" data-q="1" aria-label="Viac">+</button></div>
        </div>
        <strong>${formatPrice(l.total)}</strong>
      </div>`).join('')}
    ${missing > 0 ? `<div class="hint">Ešte ${formatPrice(missing)} a máš kuriéra zadarmo 🚚 · osobný odber je vždy zadarmo</div>` : '<div class="hint">Doprava zadarmo ✓</div>'}
    ${summary(t, null)}
    <a class="btn btn--block" href="#/objednavka">Pokračovať k objednávke</a>`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    const id = b.dataset.id;
    const next = (state.cart[id] || 0) + Number(b.dataset.q);
    if (next > 0) state.cart[id] = next; else delete state.cart[id];
    save();
    cart();
  };
}

function summary(t, shipping) {
  const total = t.goods + (shipping || 0);
  return `
    <div class="sum">
      <div><span>Medzisúčet</span><span>${formatPrice(t.subtotal)}</span></div>
      ${t.discount ? `<div class="sum__disc"><span>Vaša zľava ${ratePct(t.discountRate)} %</span><span>−${formatPrice(t.discount)}</span></div>` : ''}
      ${shipping === null ? '' : `<div><span>Doprava</span><span>${shipping ? formatPrice(shipping) : 'zadarmo'}</span></div>`}
      <div class="total"><span>${shipping === null ? 'Spolu bez dopravy' : 'Spolu'}</span><span>${formatPrice(total)}</span></div>
      <div><small>z toho DPH 23 %</small><small>${formatPrice(Math.round((total * 23) / 123))}</small></div>
    </div>`;
}

function field(name, label, value, err, extra = '') {
  return `<div class="field ${err ? 'has-err' : ''}"><label for="f-${name}">${label}</label>
    <input id="f-${name}" name="${name}" value="${esc(value)}" ${extra}>${err ? `<span class="err">${esc(err)}</span>` : ''}</div>`;
}

function dayButtons(slots, selected) {
  return `<div class="days">${slots.map((s) => {
    const [, m, d] = s.date.split('-').map(Number);
    const free = s.windows.filter((w) => w.free).length;
    return `<button type="button" class="day ${s.date === selected ? 'is-on' : ''}" data-date="${s.date}">
      <small>${DAY_SHORT[s.weekday]}</small><strong>${d}</strong><small>${MONTH_SHORT[m - 1]}</small>
      <i class="${free === s.windows.length ? 'full' : 'half'}"></i></button>`;
  }).join('')}</div>`;
}

const fulfilSwitch = (current, options) => `
  <div class="seg seg--fulfil">
    ${options.map(([type, label]) => `<button type="button" class="${current === type ? 'is-on' : ''}" data-fulfil="${type}">${label}</button>`).join('')}
  </div>`;

function checkout() {
  const t = cartTotals(state.cart, wines, state.account, myRate());
  if (!t.lines.length) { go('#/kosik'); return; }
  if (!state.account) { go('#/ucet?dalej=objednavka'); return; }
  const a = state.account;
  const pickups = pickupSlots(W.pickup, new Date(), 14);
  if (personFulfil === 'pickup' && !pickups.length) personFulfil = 'courier';
  if (personFulfil === 'pickup' && !pickups.find((p) => p.date === personPickupDate)) personPickupDate = pickups[0].date;
  const pickupDay = pickups.find((p) => p.date === personPickupDate);
  const shipping = personFulfil === 'courier' ? t.shipping : 0;
  view.innerHTML = `
    <a class="back" href="#/kosik">← Košík</a>
    <h1>Objednávka</h1>
    ${fulfilSwitch(personFulfil, [['courier', `📦 Kuriér · ${t.shipping ? formatPrice(t.shipping) : 'zadarmo'}`], ...(pickups.length ? [['pickup', '🏠 Osobný odber · zadarmo']] : [])])}
    <form id="co" novalidate>
      ${personFulfil === 'courier' ? `
        <p class="muted">Kuriér doručí do 2 – 3 pracovných dní. Pred doručením vám zavolá.</p>
        ${field('street', 'Ulica a číslo', a.street || '', '', 'autocomplete="street-address" required')}
        <div class="two">
          ${field('zip', 'PSČ', a.zip || '', '', 'inputmode="numeric" autocomplete="postal-code" required')}
          ${field('city', 'Mesto', a.city || '', '', 'autocomplete="address-level2" required')}
        </div>` : `
        <p class="muted">Vyzdvihnete si vo vinárstve: ${esc(W.settings.address)}, ${esc(W.settings.city)}</p>
        ${dayButtons(pickups, personPickupDate)}
        <div class="hint hint--gold cap">${formatDay(pickupDay.date)} · otvorené ${esc(pickupDay.windows.map((w) => w.label).join(', '))}</div>`}
      ${field('phone', 'Telefón', a.phone || '', '', 'type="tel" autocomplete="tel" required')}
      <h3>Platba</h3>
      <div class="pay">
        <label><input type="radio" name="pay" value="card" checked> 💳 Karta</label>
        <label><input type="radio" name="pay" value="cod"> ${personFulfil === 'pickup' ? '💶 Pri odbere' : '📦 Dobierka'}</label>
      </div>
      ${summary(t, shipping)}
      <button class="btn btn--block" type="submit">Odoslať objednávku · ${formatPrice(t.goods + shipping)}</button>
      <p class="demo-note">Ukážka: objednávka sa nikam neodošle a nič sa neplatí.</p>
    </form>`;
  view.onclick = (e) => {
    const f = e.target.closest('[data-fulfil]');
    if (f) { personFulfil = f.dataset.fulfil; checkout(); return; }
    const d = e.target.closest('[data-date]');
    if (d) { personPickupDate = d.dataset.date; checkout(); }
  };
  document.getElementById('co').onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    let ok = true;
    for (const input of form.querySelectorAll('input[required]')) {
      const bad = !input.value.trim();
      input.closest('.field').classList.toggle('has-err', bad);
      if (bad) ok = false;
    }
    if (!ok) { toast('Doplň chýbajúce údaje'); return; }
    const data = Object.fromEntries(new FormData(form).entries());
    state.account = { ...a, phone: data.phone, ...(personFulfil === 'courier' ? { street: data.street, zip: data.zip, city: data.city } : {}) };
    const fulfilment = personFulfil === 'courier'
      ? { type: 'courier', address: data.street, city: `${data.zip} ${data.city}`.trim(), phone: data.phone }
      : { type: 'pickup', date: pickupDay.date, window: pickupDay.windows[0].label, phone: data.phone };
    placeOrder(state.cart, fulfilment);
    state.cart = {};
    save();
  };
}

function placeOrder(items, fulfilment) {
  const now = new Date();
  const order = { ...createOrder({ id: makeOrderId(W.settings.orderPrefix, now), account: state.account, items, wines, fulfilment, now, rate: myRate() }), mine: true };
  state.orders = [order, ...state.orders].slice(0, 50);
  save();
  go(`#/hotovo/${order.id}`);
  return order;
}

function icsHref(o) {
  const f = o.fulfilment;
  const [h1, m1, h2, m2] = f.window.match(/\d+/g).map((x) => x.padStart(2, '0'));
  const d = f.date.replace(/-/g, '');
  const pickup = f.type === 'pickup';
  const where = pickup ? `${W.settings.address}, ${W.settings.city}` : `${f.address}, ${f.city}`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vino//Objednavka//SK', 'BEGIN:VEVENT', `UID:${o.id}@vino`,
    `DTSTART:${d}T${h1}${m1}00`, `DTEND:${d}T${h2}${m2}00`,
    `SUMMARY:${pickup ? 'Vyzdvihnúť víno' : 'Rozvoz vína'} – ${W.settings.shortName} (${bottlesText(o.totals.bottles)})`,
    `LOCATION:${where.replace(/,/g, '\\,')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

function fulfilSentence(o) {
  const f = o.fulfilment;
  if (f.type === 'delivery') return `Zavezieme ${formatWhen(f.date)} medzi ${esc(f.window)} na adresu ${esc(f.address)}, ${esc(f.city)}.`;
  if (f.type === 'pickup') return `Vyzdvihnutie ${formatWhen(f.date)} (${esc(f.window)}) vo vinárstve: ${esc(W.settings.address)}, ${esc(W.settings.city)}. Dáme vám vedieť, keď bude pripravené.`;
  return `Kuriér doručí do 2 – 3 pracovných dní na adresu ${esc(f.address)}, ${esc(f.city)}.`;
}

function done(id) {
  const o = state.orders.find((x) => x.id === id);
  if (!o) { go('#/'); return; }
  const f = o.fulfilment;
  const company = o.customer.type === 'company';
  const canAsk = 'Notification' in globalThis && Notification.permission === 'default';
  view.innerHTML = `
    <div class="done">
      <div class="done__icon">${FULFIL_ICON[f.type]}</div>
      <h1>Objednávka je prijatá</h1>
      ${f.date ? `<div class="slotcard">
        <small>${f.type === 'pickup' ? 'Vyzdvihnutie' : 'Zavezieme'}</small>
        <strong>${formatWhen(f.date)}</strong>
        <span>${esc(f.window)}</span>
        <p>${f.type === 'pickup' ? `${esc(W.settings.name)}<br>${esc(W.settings.address)}, ${esc(W.settings.city)}` : `${esc(o.customer.companyName || o.customer.name)}<br>${esc(f.address)}, ${esc(f.city)}`}</p>
      </div>` : ''}
      <p>${fulfilSentence(o)} ${bottlesText(o.totals.bottles)} za ${formatPrice(o.totals.gross)} s DPH.${company ? ` Faktúru so splatnosťou 14 dní pošleme na ${esc(o.customer.email)}.` : ''}</p>
      <p>Číslo objednávky <code>${esc(o.id)}</code></p>
      ${canAsk ? `<button class="btn btn--gold btn--block" data-notif>🔔 Upozorniť ma, keď ${f.type === 'pickup' ? 'bude pripravené' : 'víno vyrazí'}</button>` : ''}
      <a class="btn btn--block" href="#/stav/${esc(o.id)}" style="margin-top:10px">Sledovať objednávku</a>
      ${f.date ? `<a class="btn btn--ghost btn--block" href="${icsHref(o)}" download="objednavka-${esc(o.id)}.ics" style="margin-top:10px">📅 Pridať do kalendára</a>` : ''}
      <p class="demo-note">Toto je ukážka appky. Stav objednávky mení vinárstvo v časti „Vstup pre vinárstvo“.</p>
    </div>`;
  view.onclick = async (e) => {
    if (!e.target.closest('[data-notif]')) return;
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? 'Upozornenia zapnuté 🔔' : 'Upozornenia sú vypnuté, správu uvidíte v appke');
    e.target.closest('[data-notif]').remove();
  };
}

const TIMELINE = {
  delivery: [['new', 'Prijatá'], ['preparing', 'Pripravuje sa'], ['ready', 'Pripravená'], ['shipped', 'Na ceste'], ['done', 'Doručená']],
  courier: [['new', 'Prijatá'], ['preparing', 'Pripravuje sa'], ['ready', 'Pripravená'], ['shipped', 'U kuriéra'], ['done', 'Doručená']],
  pickup: [['new', 'Prijatá'], ['preparing', 'Pripravuje sa'], ['ready', 'Pripravená na vyzdvihnutie'], ['done', 'Vyzdvihnutá']],
};
const ORDER = ['new', 'preparing', 'ready', 'shipped', 'done'];
const timeOf = (iso) => { const d = new Date(iso); return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

function orderStatus(id) {
  const o = state.orders.find((x) => x.id === id);
  if (!o) { go('#/'); return; }
  if (myOrders().includes(o) && o.seen !== o.status) { o.seen = o.status; saveState(state, wineryId, SCOPE); }
  const steps = TIMELINE[o.fulfilment.type];
  const cur = ORDER.indexOf(o.status);
  const n = notificationFor(o, W.settings, new Date());
  view.innerHTML = `
    <a class="back" href="${companyMode() ? '#/firma/rozvozy' : '#/ucet'}">← Objednávky</a>
    <div class="eyebrow">Objednávka ${esc(o.id)}</div>
    <h1>${esc(statusLabel(o))}</h1>
    ${n ? `<div class="notice notice--static"><strong>${esc(n.title)}</strong><span>${esc(n.body)}</span></div>` : ''}
    <ol class="timeline">
      ${steps.map(([s, label]) => {
        const h = o.history.find((x) => x.status === s);
        const idx = ORDER.indexOf(s);
        const cls = idx < cur ? 'is-done' : idx === cur ? 'is-now' : '';
        return `<li class="${cls}"><strong>${label}</strong>${h ? `<small>${timeOf(h.at)}</small>` : ''}</li>`;
      }).join('')}
    </ol>
    <div class="box"><p>${fulfilSentence(o)}</p></div>
    <div class="sum">
      ${o.lines.map((l) => `<div><span>${l.qty}× ${esc(shortName(l.name))}</span><span>${formatPrice(l.unit * l.qty)}</span></div>`).join('')}
      ${o.totals.discount ? `<div class="sum__disc"><span>Zľava ${ratePct(o.totals.discountRate)} %</span><span>−${formatPrice(o.totals.discount)}</span></div>` : ''}
      ${o.totals.shipping ? `<div><span>Doprava</span><span>${formatPrice(o.totals.shipping)}</span></div>` : ''}
      <div class="total"><span>Spolu s DPH</span><span>${formatPrice(o.totals.gross)}</span></div>
    </div>
    <a class="btn btn--ghost btn--block" href="${APP ? `${appUrl('vinarstvo')}#/admin/obj/${esc(o.id)}` : `#/admin/obj/${esc(o.id)}`}" ${APP ? 'target="_blank" rel="noopener"' : ''}>Ukážka: otvoriť ako vinárstvo →</a>`;
}

function ordersList(list, emptyHtml) {
  if (!list.length) return emptyHtml;
  return list.map((o) => {
    const f = o.fulfilment;
    const [, m, d] = (f.date || o.createdAt.slice(0, 10)).split('-').map(Number);
    return `<a class="delivery ${isOpen(o) ? 'is-future' : ''}" href="#/stav/${esc(o.id)}">
      <div class="delivery__date"><strong>${d}</strong><small>${MONTH_SHORT[m - 1]}</small></div>
      <div>
        <span class="chip-status ${isOpen(o) ? '' : 'chip-status--done'}">${esc(statusLabel(o))}</span>
        <div class="cap"><strong>${FULFIL_ICON[f.type]} ${f.date ? formatDay(f.date) : 'Kuriér'}</strong>${f.window ? `, ${esc(f.window)}` : ''}</div>
        <small>${bottlesText(o.totals.bottles)} · ${formatPrice(o.totals.gross)} · ${esc(o.id)}</small>
      </div>
      <span class="delivery__go">→</span>
    </a>`;
  }).join('');
}

function account(params) {
  const next = params.get('dalej');
  const forced = companyMode() && !isCompany(state.account);
  const a = accountDraft || (forced ? null : state.account) || { type: companyMode() ? 'company' : 'person', name: '', email: '', region: W.regions[0]?.id };
  accountDraft = a;
  const errors = a._errors || {};
  const company = a.type === 'company';
  const registered = state.account && !a._editing && !forced;
  if (registered && !next) {
    const s = state.account;
    view.innerHTML = `
      ${bannerHtml()}
      <h1>Môj účet</h1>
      <div class="box">
        <div class="eyebrow">${s.demo ? 'Ukážkový firemný účet' : isCompany(s) ? 'Firemný zákazník' : 'Súkromná osoba'}</div>
        <p><strong>${esc(s.name)}</strong><br>${esc(s.email)}</p>
        ${isCompany(s) ? `<p>${esc(s.companyName)}<br>IČO ${esc(s.ico)} · DIČ ${esc(s.dic)}${s.icDph ? ` · IČ DPH ${esc(s.icDph)}` : ''}</p>
        <p>Prevádzka: ${esc(s.address || '–')}, ${esc(s.city || '')}<br>Rozvoz: ${esc(regionOf(s.region, W.regions).label)}</p>` : ''}
      </div>
      ${!companyMode() ? `<h2>Moje objednávky</h2>${ordersList(myOrders(), '<p class="muted">Zatiaľ žiadne objednávky.</p>')}` : ''}
      <button class="btn btn--ghost btn--block" data-edit style="margin-top:14px">Upraviť údaje</button>
      ${myRate() ? `<div class="hint hint--gold">Vaša zľava ${ratePct(myRate())} % sa uplatní automaticky na celú objednávku.</div>` : ''}
      ${APP ? '' : `<button class="btn btn--ghost btn--block" data-switch style="margin-top:10px">${companyMode() ? 'Nakupovať pre seba' : 'Nakupovať pre firmu'}</button>
      <a class="btn btn--ghost btn--block" href="#/admin" style="margin-top:10px">Vstup pre vinárstvo</a>`}
      <p style="text-align:center"><button class="link" data-logout>Odhlásiť sa</button></p>
      <p class="demo-note">Ukážka: údaje sú uložené iba v tomto telefóne.</p>`;
    view.onclick = (e) => {
      if (e.target.closest('[data-edit]')) { accountDraft = { ...state.account, _editing: true }; account(params); }
      if (e.target.closest('[data-logout]')) {
        if (s.demo) state.orders = state.orders.filter((o) => customerKey(o.customer) !== customerKey(s));
        state.account = null; state.mode = APP === 'firma' ? 'company' : APP === 'zakaznik' ? 'person' : null; accountDraft = null; b2bDraft = null;
        save(); toast('Odhlásené'); go(APP ? '#/' : '#/vitaj');
      }
      if (e.target.closest('[data-switch]')) {
        state.mode = companyMode() ? 'person' : 'company';
        if (companyMode()) enterDemoCompany();
        save();
        go(companyMode() ? '#/firma' : '#/');
      }
    };
    return;
  }
  view.innerHTML = `
    <h1>${forced ? 'Registrácia firmy' : state.account ? 'Upraviť účet' : 'Registrácia'}</h1>
    <p style="color:var(--muted)">${next ? 'Pred objednávkou potrebujeme pár údajov.' : 'Ako budete nakupovať?'}</p>
    <div class="seg" role="tablist" ${forced ? 'hidden' : ''}>
      <button type="button" class="${!company ? 'is-on' : ''}" data-type="person">Súkromná osoba</button>
      <button type="button" class="${company ? 'is-on' : ''}" data-type="company">Firma</button>
    </div>
    ${company ? `<div class="hint hint--gold">${pct() ? `Firmy majú ceny −${pct()} % a faktúru na IČO.` : 'Firmy dostávajú faktúru na IČO a rozvoz naším autom.'}</div>` : ''}
    <form id="acc" novalidate>
      ${field('name', company ? 'Kontaktná osoba' : 'Meno a priezvisko', a.name, errors.name, 'autocomplete="name"')}
      ${field('email', 'E-mail', a.email, errors.email, 'type="email" autocomplete="email" inputmode="email"')}
      ${company ? `
        ${field('companyName', 'Názov firmy', a.companyName, errors.companyName, 'autocomplete="organization"')}
        <div class="two">
          ${field('ico', 'IČO', a.ico, errors.ico, 'inputmode="numeric" placeholder="8 číslic"')}
          ${field('dic', 'DIČ', a.dic, errors.dic, 'inputmode="numeric" placeholder="10 číslic"')}
        </div>
        ${field('icDph', 'IČ DPH (nepovinné)', a.icDph, errors.icDph, 'placeholder="SK1234567890"')}
        <h3 style="margin-top:8px">Prevádzka a rozvoz</h3>
        ${field('address', 'Adresa prevádzky', a.address, errors.address, 'autocomplete="street-address"')}
        ${field('city', 'Mesto', a.city, errors.city, 'autocomplete="address-level2"')}
        <div class="field"><label for="f-region">Región rozvozu</label>
          <select id="f-region" name="region">${W.regions.map((r) => `<option value="${esc(r.id)}" ${a.region === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>
          <small>Podľa regiónu vám ukážeme dni, keď k vám ide naše auto.</small></div>` : ''}
      <button class="btn btn--block" type="submit">${state.account && !forced ? 'Uložiť' : 'Zaregistrovať sa'}</button>
    </form>`;
  const form = document.getElementById('acc');
  const read = () => Object.fromEntries(new FormData(form).entries());
  view.onclick = (e) => {
    const t = e.target.closest('[data-type]');
    if (t) { accountDraft = { ...accountDraft, ...read(), type: t.dataset.type, _errors: {} }; account(params); }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = { ...read(), type: accountDraft.type };
    for (const k of Object.keys(data)) data[k] = String(data[k]).trim();
    const v = validateAccount(data);
    if (!v.ok) { accountDraft = { ...accountDraft, ...data, _errors: v.errors }; account(params); return; }
    if (data.type === 'company') {
      data.ico = data.ico.replace(/\s+/g, '');
      data.dic = data.dic.replace(/\s+/g, '');
      data.icDph = (data.icDph || '').replace(/\s+/g, '').toUpperCase();
    }
    const wasEditing = Boolean(state.account) && !forced;
    state.account = data;
    state.mode = data.type === 'company' ? 'company' : 'person';
    accountDraft = null;
    save();
    toast(wasEditing ? 'Údaje uložené' : data.type === 'company' ? 'Vitajte! Firemný účet je aktívny.' : 'Vitaj!');
    go(next ? `#/${next}` : !wasEditing && data.type === 'company' ? '#/firma' : '#/ucet');
  };
}

// ---------- firma ----------
const lastOrder = () => myOrders().find((o) => o.customer.type === 'company') || null;

function enterDemoCompany() {
  if (isCompany(state.account)) return;
  state.account = demoCompany(W.settings, W.regions);
  if (!myOrders().length) state.orders = [...demoHistory(W, state.account, new Date()).map((o) => ({ ...o, mine: true })), ...state.orders];
  b2bDraft = null;
}

function requireCompany() {
  if (!isCompany(state.account)) { enterDemoCompany(); save(); }
  return true;
}

function ensureDraft() {
  if (!b2bDraft) b2bDraft = prefill(lastOrder(), wines);
}

function addToOrder(id, qty) {
  ensureDraft();
  b2bDraft[id] = clampQty((b2bDraft[id] || 0) + qty);
  toast(`Do objednávky: +${bottlesText(qty)}`);
}

function bcard(w, lastQty) {
  const t = taste[w.slug];
  const sold = w.inStock === false;
  const qty = b2bDraft[w.id] || 0;
  return `
    <article class="bcard ${sold ? 'is-sold' : ''} ${qty ? 'has-qty' : ''}" data-card="${esc(w.id)}">
      <a class="bcard__img" href="#/vino/${w.slug}"><img src="${esc(imgOf(w))}" alt="" loading="lazy"></a>
      <div class="bcard__body">
        <a class="bcard__name" href="#/vino/${w.slug}">${esc(shortName(w.name))}</a>
        <div class="bcard__meta">${t ? `${COLOR[t.color]} · ${SWEET[t.sweetness].toLowerCase()} · ${BODY[t.body].toLowerCase()} telo` : ''}</div>
        ${t ? `<p class="bcard__pitch">${t.foods.length ? `Ponúknite k: ${t.foods.map((f) => FOOD[f]).join(', ')}<br>` : ''}Podávať pri ${servingTemp(t)}</p>` : ''}
        <div class="bcard__price"><strong>${formatPrice(netPrice(w, state.account, myRate()))}</strong> bez DPH / fľ.
          <span class="stock ${sold ? 'stock--out' : ''}">${sold ? 'Vypredané' : w.stock ? `Skladom ${w.stock} ks` : 'Skladom'}</span></div>
        ${sold ? '' : `
        <div class="bcard__qty">
          <div class="qty"><button data-step="-1" data-id="${esc(w.id)}" aria-label="O kartón menej">−</button><input data-qty="${esc(w.id)}" value="${qty || ''}" placeholder="0" inputmode="numeric" pattern="[0-9]*" aria-label="Počet fliaš"><button data-step="1" data-id="${esc(w.id)}" aria-label="O kartón viac">+</button></div>
          <small>${lastQty ? `naposledy ${lastQty} ks` : `po ${CARTON} ks`}</small>
        </div>`}
      </div>
    </article>`;
}

function updateBar() {
  const t = orderTotals(b2bDraft, wines, state.account, myRate());
  const b = document.getElementById('obBottles');
  if (!b) return;
  b.textContent = t.bottles ? bottlesText(t.bottles) : 'Zatiaľ nič';
  document.getElementById('obSum').textContent = t.bottles ? `${formatPrice(t.net)} bez DPH · ${formatPrice(t.gross)} s DPH` : 'Zadajte počty fliaš';
  document.getElementById('obGo').disabled = !t.bottles;
}

function firmaHome() {
  requireCompany();
  ensureDraft();
  const a = state.account;
  const last = lastOrder();
  const lastItems = last?.items || {};
  const region = regionOf(a.region, W.regions);
  const next = myOrders().filter((o) => isOpen(o) && o.fulfilment.date).sort((x, y) => x.fulfilment.date.localeCompare(y.fulfilment.date))[0];
  const mine = wines.filter((w) => lastItems[w.id]).sort((x, y) => lastItems[y.id] - lastItems[x.id]);
  const rest = wines.filter((w) => !lastItems[w.id]).sort((x, y) => (x.inStock === false) - (y.inStock === false));
  document.body.classList.add('has-obar');
  view.innerHTML = `
    ${bannerHtml()}
    <section class="bhero">
      <div class="eyebrow">Firemná objednávka${a.demo ? ' · demo účet' : ''}</div>
      <h1>${esc(a.companyName)}</h1>
      <p>${esc(a.city || '')} · rozvoz ${region.days.map((d) => DAY_SHORT[d]).join(' a ')}, objednávky do ${W.settings.cutoffHour}:00 deň vopred</p>
      ${myRate() ? `<span class="bhero__disc">Vaša zľava ${ratePct(myRate())} % na celú objednávku</span>` : ''}
      ${next ? `<a class="bhero__next" href="#/stav/${esc(next.id)}">${FULFIL_ICON[next.fulfilment.type]} ${esc(statusLabel(next))}: <strong>${formatWhen(next.fulfilment.date)}</strong>, ${esc(next.fulfilment.window)}</a>` : ''}
      ${last ? `<div class="bhero__last"><span>Posledná objednávka<br><strong>${bottlesText(last.totals.bottles)} · ${last.fulfilment.date ? formatDay(last.fulfilment.date) : ''}</strong></span><button class="btn btn--gold" data-repeat>Zopakovať</button></div>` : ''}
    </section>
    ${last ? '<div class="hint hint--gold">Počty sú predvyplnené podľa poslednej objednávky. Stačí ich upraviť.</div>' : `<div class="hint hint--gold">Prvá objednávka: pri víne zvoľte počet fliaš. Tlačidlá + a − pridávajú po kartónoch (${CARTON} ks).</div>`}
    ${mine.length ? `<h2>Vaše vína</h2>${mine.map((w) => bcard(w, lastItems[w.id])).join('')}<h2>Ďalšie z ponuky</h2>` : '<h2>Ponuka vín</h2>'}
    ${rest.map((w) => bcard(w, 0)).join('')}
    <p style="text-align:center"><button class="link" data-reset>Vynulovať počty</button></p>
    <div class="obar">
      <div><strong id="obBottles"></strong><small id="obSum"></small></div>
      <button class="btn btn--gold" id="obGo" data-go>Doručenie →</button>
    </div>`;
  updateBar();
  const setQty = (id, qty) => {
    if (qty) b2bDraft[id] = qty; else delete b2bDraft[id];
    const input = view.querySelector?.(`[data-qty="${id}"]`);
    if (input) input.value = qty || '';
    view.querySelector?.(`[data-card="${id}"]`)?.classList.toggle('has-qty', qty > 0);
    updateBar();
  };
  view.onclick = (e) => {
    const s = e.target.closest('[data-step]');
    if (s) setQty(s.dataset.id, step(b2bDraft[s.dataset.id] || 0, Number(s.dataset.step)));
    if (e.target.closest('[data-repeat]')) { b2bDraft = prefill(last, wines); firmaHome(); toast('Predvyplnené podľa poslednej objednávky'); }
    if (e.target.closest('[data-reset]')) { b2bDraft = {}; firmaHome(); }
    if (e.target.closest('[data-go]')) go('#/firma/termin');
  };
  view.oninput = (e) => {
    const id = e.target.dataset?.qty;
    if (!id) return;
    const q = clampQty(e.target.value.replace(/\D/g, ''));
    if (q) b2bDraft[id] = q; else delete b2bDraft[id];
    e.target.closest('.bcard')?.classList.toggle('has-qty', q > 0);
    updateBar();
  };
  view.onchange = (e) => {
    const id = e.target.dataset?.qty;
    if (id) e.target.value = b2bDraft[id] || '';
  };
}

function firmaTermin() {
  requireCompany();
  ensureDraft();
  const t = orderTotals(b2bDraft, wines, state.account, myRate());
  if (!t.bottles) { go('#/firma'); return; }
  const listNet = Math.round((t.listGross * 100) / (100 + VAT_RATE));
  const a = state.account;
  const now = new Date();
  const deliveries = deliverySlots(a.region, now, 3, { regions: W.regions, cutoffHour: W.settings.cutoffHour });
  const pickups = pickupSlots(W.pickup, now, 21);
  if (!booking) booking = { type: deliveries.length ? 'delivery' : 'pickup' };
  if (booking.type === 'pickup' && !pickups.length) booking = { type: 'delivery' };
  const slots = booking.type === 'pickup' ? pickups : deliveries;
  if (!slots.length) { view.innerHTML = '<a class="back" href="#/firma">← Objednávka</a><div class="empty"><span>📅</span>Momentálne nie sú voľné termíny. Zavolajte nám.</div>'; return; }
  const day = slots.find((s) => s.date === booking.date) || slots[0];
  if (booking.date !== day.date || !day.windows.find((w) => w.label === booking.window && w.free)) {
    booking = { ...booking, date: day.date, window: day.windows.find((w) => w.free).label };
  }
  const pickup = booking.type === 'pickup';
  view.innerHTML = `
    <a class="back" href="#/firma">← Objednávka</a>
    <div class="eyebrow">Doručenie</div>
    <h1>${pickup ? 'Kedy si víno vyzdvihnete?' : 'Kedy vám víno privezieme?'}</h1>
    ${fulfilSwitch(booking.type, [['delivery', '🚚 Rozvoz naším autom'], ...(pickups.length ? [['pickup', '🏠 Vyzdvihnem si']] : [])])}
    <p class="muted">${pickup ? `Vo vinárstve: ${esc(W.settings.address)}, ${esc(W.settings.city)}` : `Na adresu ${esc(a.address)}, ${esc(a.city)} · ${esc(regionOf(a.region, W.regions).label)}. Objednávky do ${W.settings.cutoffHour}:00 deň vopred.`}</p>
    ${dayButtons(slots, day.date)}
    <h3 class="cap">${formatDay(day.date)}</h3>
    <div class="windows">
      ${day.windows.map((w) => `<button class="win ${booking.window === w.label ? 'is-on' : ''}" data-win="${esc(w.label)}" ${w.free ? '' : 'disabled'}>
        <span class="win__icon">${w.free ? (pickup ? '🏠' : '🚚') : '⛔'}</span><span><strong>${esc(w.label)}</strong><small>${pickup ? 'otvorené' : w.free ? (Number.parseInt(w.label, 10) < 12 ? 'doobeda' : 'poobede') : 'obsadené'}</small></span></button>`).join('')}
    </div>
    <div class="sum">
      ${t.lines.map((l) => `<div><span>${l.qty}× ${esc(shortName(l.wine.name))}</span><span>${formatPrice(l.unitNet * l.qty)}</span></div>`).join('')}
      ${t.discount ? `<div class="sum__disc"><span>Vaša zľava ${ratePct(t.discountRate)} %</span><span>−${formatPrice(listNet - t.net)}</span></div>` : ''}
      <div class="total"><span>Spolu bez DPH</span><span>${formatPrice(t.net)}</span></div>
      <div><small>DPH 23 %</small><small>${formatPrice(t.vat)}</small></div>
      <div><strong>S DPH</strong><strong>${formatPrice(t.gross)}</strong></div>
      <div><small>${pickup ? 'Odber' : 'Rozvoz'}</small><small>zadarmo · platba faktúrou, splatnosť 14 dní</small></div>
    </div>
    <button class="btn btn--block" data-confirm>Potvrdiť: ${formatWhen(day.date)}, ${esc(booking.window)}</button>
    <p class="demo-note">Ukážka: objednávka sa nikam neodošle.</p>`;
  view.querySelector?.('.day.is-on')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  view.onclick = (e) => {
    const f = e.target.closest('[data-fulfil]');
    if (f) { booking = { type: f.dataset.fulfil }; firmaTermin(); return; }
    const d = e.target.closest('[data-date]');
    if (d) { booking = { type: booking.type, date: d.dataset.date }; firmaTermin(); return; }
    const w = e.target.closest('[data-win]');
    if (w && !w.disabled) { booking = { ...booking, window: w.dataset.win }; firmaTermin(); return; }
    if (e.target.closest('[data-confirm]')) {
      const items = Object.fromEntries(t.lines.map((l) => [l.wine.id, l.qty]));
      const fulfilment = pickup ? { type: 'pickup', date: booking.date, window: booking.window }
        : { type: 'delivery', date: booking.date, window: booking.window, address: a.address, city: a.city };
      b2bDraft = null;
      booking = null;
      placeOrder(items, fulfilment);
    }
  };
}

function firmaRozvozy() {
  requireCompany();
  const list = [...myOrders()].sort((x, y) => (y.fulfilment.date || y.createdAt).localeCompare(x.fulfilment.date || x.createdAt));
  view.innerHTML = `
    ${bannerHtml()}
    <h1>Objednávky</h1>
    ${ordersList(list, '<div class="empty"><span>🚚</span>Zatiaľ žiadne objednávky.<br><br><a class="btn" href="#/firma">Prvá objednávka</a></div>')}`;
}

// ---------- router ----------
function go(hash) {
  if (location.hash === hash) route(); else location.hash = hash;
}

const adminCtx = () => ({
  view, state, W, wineryId, index, save, go, toast, esc, formatPrice, shortName, imgOf, notify, bottlesText, APP, appUrl,
  reload: () => location.reload(),
});

function route() {
  view.onclick = null;
  view.oninput = null;
  view.onchange = null;
  document.body.classList.remove('has-obar', 'no-tabs');
  const { parts, params } = parseHash();
  let [page, arg, arg2] = parts;
  if (APP === 'vinarstvo' && page !== 'admin') { go('#/admin'); return; }
  if (APP && APP !== 'vinarstvo' && page === 'admin') { location.href = `${appUrl('vinarstvo')}#/admin`; return; }
  if (page === 'admin') {
    tabSet = 'admin';
    activeTab = { prehlad: 'prehlad', priprava: 'priprava', data: 'data', odberatelia: 'odberatelia' }[arg] || 'admin';
    updateChrome();
    renderAdmin(adminCtx(), parts.slice(1), params);
    window.scrollTo(0, 0);
    return;
  }
  if (!state.age && APP !== 'firma') { ageGate(); return; }
  if (!APP && (!state.mode || page === 'vitaj')) { welcome(); return; }
  if (APP && page === 'vitaj') page = undefined;
  if (companyMode() && (!page || page === 'kosik' || page === 'objednavka')) page = 'firma';
  if (!companyMode() && page === 'firma') page = undefined;
  tabSet = companyMode() ? 'company' : 'person';
  activeTab = page === 'firma' ? (arg === 'rozvozy' ? 'rozvozy' : 'firma')
    : page === 'stav' || page === 'hotovo' ? (companyMode() ? 'rozvozy' : 'ucet')
      : { chut: 'chut', vysledok: 'chut', obchod: 'obchod', vino: 'obchod', kosik: 'kosik', objednavka: 'kosik', ucet: 'ucet' }[page] || 'home';
  updateChrome();
  if (page !== 'ucet') accountDraft = null;
  switch (page) {
    case 'firma':
      if (arg === 'termin') firmaTermin();
      else if (arg === 'rozvozy') firmaRozvozy();
      else firmaHome();
      break;
    case 'chut': quiz.step = 0; quiz.answers = {}; quizStep(); break;
    case 'vysledok': results(); break;
    case 'obchod': shop(params); break;
    case 'vino': detail(arg); break;
    case 'kosik': cart(); break;
    case 'ucet': account(params); break;
    case 'objednavka': checkout(); break;
    case 'hotovo': done(arg); break;
    case 'stav': orderStatus(arg); break;
    default: home();
  }
  void arg2;
  window.scrollTo(0, 0);
  view.focus?.({ preventScroll: true });
}

function lockApp() {
  if (APP === 'firma') {
    state.mode = 'company';
    if (!isCompany(state.account)) enterDemoCompany();
    saveState(state, wineryId, SCOPE);
  } else if (APP === 'zakaznik') {
    state.mode = 'person';
    if (isCompany(state.account)) state.account = null;
  }
}

async function fetchText(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function start() {
  try {
    index = JSON.parse(await fetchText('wineries/index.json'));
    let stored = null;
    try { stored = localStorage.getItem('winery'); } catch { /* bez úložiska */ }
    wineryId = pickWineryId(location.search, stored, index.map((x) => x.id));
    try { localStorage.setItem('winery', wineryId); } catch { /* bez úložiska */ }
    state = loadState(wineryId, SCOPE);
    const entry = index.find((x) => x.id === wineryId);
    W = await loadWinery(wineryId, { fetchText, sheetId: state.sheetId || entry?.sheetId });
    wines = W.wines;
    taste = W.taste;
    configurePricing(W.settings);
    applyBranding();
  } catch (e) {
    view.innerHTML = `<div class="empty"><span>📡</span>Nepodarilo sa načítať vína. Skontroluj pripojenie a skús znova.<br><small>${esc(e.message)}</small></div>`;
    return;
  }
  lockApp();
  updateChrome();
  window.addEventListener('hashchange', route);
  // Ukážka v troch oknách: zmena v jednej appke (objednávka, stav, zľava) sa hneď prejaví v ostatných.
  window.addEventListener('storage', (e) => {
    if (e.key && !e.key.startsWith(`${wineryId}.`)) return;
    state = loadState(wineryId, SCOPE);
    lockApp();
    route();
  });
  route();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}

start();
