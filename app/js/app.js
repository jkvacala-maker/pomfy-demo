// Pomfy ukážka: hash router a obrazovky.
import { QUESTIONS, recommend } from './recommend.js';
import { cartTotals, formatPrice, isCompany, unitPrice, validateAccount, FREE_SHIPPING_FROM, COMPANY_DISCOUNT } from './shop.js';
import { loadState, saveState } from './store.js';
import { deliverySlots, formatDay, formatWhen, isoDate, regionOf, REGIONS } from './delivery.js';
import { CARTON, clampQty, DEMO_COMPANY, demoOrder, netPrice, orderTotals, prefill, servingTemp, step } from './b2b.js';

const view = document.getElementById('view');
const state = loadState();
let wines = [];
let taste = {};
const quiz = { step: 0, answers: {} };
let accountDraft = null;
let b2bDraft = null; // rozpracovaná firemná objednávka {id: qty}
let pickedSlot = null; // {date, window}
let activeTab = 'home';
const companyMode = () => state.mode === 'company';

const CATS = [
  { id: 'biele', label: 'Biele', emoji: '🥂', hint: 'Rizling, Veltlín, Sauvignon' },
  { id: 'cervene', label: 'Červené', emoji: '🍷', hint: 'Pinot Noir, Merlot, Cabernet' },
  { id: 'ruzove', label: 'Ružové', emoji: '🌸', hint: 'Svieže a suché' },
  { id: 'sumive', label: 'Perlivé', emoji: '✨', hint: 'Frizzante' },
];
const SWEET = { dry: 'Suché', offdry: 'Polosuché', semisweet: 'Polosladké' };
const COLOR = { white: 'Biele', red: 'Červené', rose: 'Ružové', sparkling: 'Perlivé' };
const BODY = { 1: 'Ľahké', 2: 'Stredné', 3: 'Plné' };
const FOOD = { ryba: 'ryba', hydina: 'hydina', maso: 'mäso', syry: 'syry', zelenina: 'zelenina', dezert: 'dezert' };

// ---------- pomocníci ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shortName = (name) => name.replace(/\s*0,75\s*l?$/i, '').replace(/\s+(suché|polosuché|polosladké|suche)$/i, '').replace(/,\s*$/, '').trim();
const bySlug = (slug) => wines.find((w) => w.slug === slug);
const save = () => { saveState(state); updateChrome(); };

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('is-on'), 2200);
}

function addToCart(id, qty = 1) {
  state.cart[id] = (state.cart[id] || 0) + qty;
  save();
  toast('Pridané do košíka 🍷');
}

function priceHtml(wine) {
  if (companyMode() && isCompany(state.account)) return `<span class="price">${formatPrice(netPrice(wine, state.account))} <small>bez DPH</small></span>`;
  const unit = unitPrice(wine, state.account);
  const was = Math.max(wine.regularPrice, wine.price);
  return `<span class="price">${formatPrice(unit)}${was > unit ? `<s>${formatPrice(was)}</s>` : ''}</span>`;
}

const TABS = {
  person: [['home', '#/', '🏠', 'Domov'], ['chut', '#/chut', '✨', 'Chuť'], ['obchod', '#/obchod', '🍇', 'Obchod'], ['kosik', '#/kosik', '🛒', 'Košík'], ['ucet', '#/ucet', '👤', 'Účet']],
  company: [['firma', '#/firma', '📋', 'Objednať'], ['obchod', '#/obchod', '🍇', 'Vína'], ['rozvozy', '#/firma/rozvozy', '🚚', 'Rozvozy'], ['ucet', '#/ucet', '🏢', 'Účet']],
};

function updateChrome() {
  const tabs = TABS[companyMode() ? 'company' : 'person'];
  const nav = document.getElementById('tabs');
  nav.innerHTML = tabs.map(([id, href, icon, label]) =>
    `<a href="${href}" data-tab="${id}" class="${id === activeTab ? 'is-active' : ''}"><span>${icon}${id === 'kosik' ? '<b id="cartCount" hidden></b>' : ''}</span>${label}</a>`).join('');
  nav.classList.toggle('is-4', tabs.length === 4);
  const count = Object.values(state.cart).reduce((a, b) => a + b, 0);
  const badge = document.getElementById('cartCount');
  if (badge) { badge.hidden = count === 0; badge.textContent = count; }
  document.getElementById('companyBadge').hidden = !isCompany(state.account);
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(query) };
}

// ---------- obrazovky ----------
function ageGate() {
  document.body.classList.add('no-tabs');
  view.innerHTML = `
    <section class="age">
      <img src="img/logo.svg" alt="Pomfy">
      <h1>Vitaj vo vinárstve Pomfy</h1>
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
    if (b.dataset.age === 'yes') {
      state.age = true;
      save();
      document.body.classList.remove('no-tabs');
      view.onclick = null;
      route();
    } else {
      document.getElementById('ageNo').hidden = false;
    }
  };
}

function home() {
  const greeting = state.account ? `Ahoj, ${esc(state.account.name.split(' ')[0])}!` : 'Dobrý deň!';
  view.innerHTML = `
    <section class="hero">
      <div class="eyebrow">${greeting}</div>
      <h1>Na čo máš dnes chuť?</h1>
      <p>Štyri ťuknutia a odporučíme ti víno z našich vinohradov vo Vinosadoch.</p>
      <a class="btn btn--gold" href="#/chut">Nájdi moje víno →</a>
    </section>
    <h2>Naše vína</h2>
    <div class="cats">
      ${CATS.map((c) => `<a class="cat" href="#/obchod?farba=${c.id}"><span>${c.emoji}</span><strong>${c.label}</strong><small>${c.hint}</small></a>`).join('')}
    </div>
    ${isCompany(state.account)
      ? `<div class="hint hint--gold">Firemné ceny −${COMPANY_DISCOUNT * 100} % sú aktívne pre ${esc(state.account.companyName)}.</div>`
      : `<a class="box" href="#/ucet" style="display:block;text-decoration:none;color:inherit"><strong>Nakupujete pre firmu?</strong><p>Zaregistrujte firmu a získajte firemné ceny −${COMPANY_DISCOUNT * 100} % a faktúru. →</p></a>`}
    <div class="story">
      <div class="eyebrow">Vinárstvo Martin Pomfy</div>
      <p>Malokarpatské vinohrady vo Vinosadoch, od roku 2021 v ekologickom režime. Minimálne zásahy, nízky obsah histamínu a SO₂.</p>
    </div>`;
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
    else { view.onclick = null; location.hash = '#/vysledok'; }
  };
}

function results() {
  if (QUESTIONS.some((q) => !(q.id in quiz.answers))) { location.hash = '#/chut'; return; }
  const picks = recommend(wines, taste, quiz.answers);
  const label = ['Najlepšia zhoda', 'Druhá voľba', 'Tretia voľba'];
  view.innerHTML = `
    <div class="eyebrow">Tvoj výber na dnes</div>
    <h1>Toto ti bude chutiť</h1>
    ${picks.map((p, i) => `
      <article class="pick ${i === 0 ? 'pick--top' : ''}">
        <a class="pick__img" href="#/vino/${p.wine.slug}"><img src="${esc(p.wine.image)}" alt="" loading="lazy"></a>
        <div>
          <div class="pick__rank">${label[i]}</div>
          <h3><a href="#/vino/${p.wine.slug}">${esc(shortName(p.wine.name))}</a></h3>
          ${p.reasons.length ? `<ul class="reasons">${p.reasons.map((r) => `<li>✓ ${esc(r)}</li>`).join('')}</ul>` : ''}
          <p class="note">${esc(taste[p.wine.slug].note)}</p>
          <div class="row">${priceHtml(p.wine)}<button class="btn" data-add="${p.wine.id}">Do košíka</button></div>
        </div>
      </article>`).join('')}
    <button class="btn btn--ghost btn--block" data-again>Skúsiť znova</button>
    <p class="demo-note">Odporúčanie vychádza z chuťového profilu vína: farba, sladkosť, telo a párovanie s jedlom.</p>`;
  view.onclick = (e) => {
    const add = e.target.closest('[data-add]');
    if (add) addToCart(add.dataset.add);
    if (e.target.closest('[data-again]')) { quiz.step = 0; quiz.answers = {}; location.hash = '#/chut'; }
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
  view.innerHTML = `
    <h1>Obchod</h1>
    <div class="chips">
      <a class="chip ${!farba ? 'is-on' : ''}" href="${link('farba', '')}">Všetky</a>
      ${CATS.map((c) => `<a class="chip ${farba === c.id ? 'is-on' : ''}" href="${link('farba', c.id)}">${c.emoji} ${c.label}</a>`).join('')}
    </div>
    <div class="chips">
      ${Object.entries(SWEET).map(([k, v]) => `<a class="chip ${sladkost === k ? 'is-on' : ''}" href="${link('sladkost', sladkost === k ? '' : k)}">${v}</a>`).join('')}
    </div>
    <div class="toolbar">
      <span>${list.length} ${list.length === 1 ? 'víno' : list.length < 5 ? 'vína' : 'vín'}</span>
      <select id="sort" aria-label="Zoradiť">
        <option value="cena" ${sort === 'cena' ? 'selected' : ''}>Od najlacnejšieho</option>
        <option value="cena-desc" ${sort === 'cena-desc' ? 'selected' : ''}>Od najdrahšieho</option>
      </select>
    </div>
    ${list.length ? `<div class="grid">${list.map(card).join('')}</div>`
      : `<div class="empty"><span>🍇</span>Takú kombináciu momentálne nemáme.<br><a href="#/obchod">Zobraziť všetky vína</a></div>`}`;
  document.getElementById('sort').onchange = (e) => { location.hash = link('zoradit', e.target.value); };
  view.onclick = null;
}

function card(w) {
  const t = taste[w.slug];
  const sold = w.inStock === false;
  const sale = w.regularPrice > w.price;
  return `
    <a class="card" href="#/vino/${w.slug}">
      <div class="card__img">
        <img src="${esc(w.image)}" alt="" loading="lazy">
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
    <a class="back" href="#/obchod">← Obchod</a>
    <div class="detail">
      <div class="detail__img"><img src="${esc(w.image)}" alt="${esc(w.name)}"></div>
      <h1>${esc(shortName(w.name))}</h1>
      ${priceHtml(w)} <small style="color:var(--muted)">· 0,75 l</small>
      ${isCompany(state.account) ? `<div class="hint hint--gold">Firemná cena −${COMPANY_DISCOUNT * 100} %</div>` : ''}
      ${t ? `<p style="margin-top:12px">${esc(t.note)}</p>
      <dl class="profile">
        <dt>Farba</dt><dd>${COLOR[t.color]}</dd>
        <dt>Sladkosť</dt><dd>${SWEET[t.sweetness]}</dd>
        <dt>Telo</dt><dd>${dots(t.body)} ${BODY[t.body]}</dd>
        <dt>Hodí sa k</dt><dd>${t.foods.map((f) => FOOD[f]).join(', ')}</dd>
      </dl>` : ''}
      ${sold ? '<div class="hint hint--gold">Momentálne vypredané. Opýtajte sa nás na ďalší ročník.</div>' : `
      <div class="buy">
        <div class="qty"><button data-q="-1" aria-label="Menej">−</button><output id="qty">${qty}</output><button data-q="1" aria-label="Viac">+</button></div>
        <button class="btn" data-add>${companyMode() ? 'Pridať do objednávky' : 'Do košíka'}</button>
      </div>`}
      ${companyMode() && t ? `<div class="hint hint--gold">Podávať pri ${servingTemp(t)} · predaj po kartónoch (${CARTON} fliaš)</div>` : ''}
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
  const t = cartTotals(state.cart, wines, state.account);
  if (!t.lines.length) {
    view.innerHTML = `<h1>Košík</h1><div class="empty"><span>🛒</span>Košík je prázdny.<br><br><a class="btn" href="#/chut">Nájdi víno podľa chuti</a></div>`;
    view.onclick = null;
    return;
  }
  const missing = FREE_SHIPPING_FROM - t.subtotal;
  view.innerHTML = `
    <h1>Košík</h1>
    ${t.lines.map((l) => `
      <div class="line">
        <img src="${esc(l.wine.image)}" alt="">
        <div>
          <div class="line__name">${esc(shortName(l.wine.name))}</div>
          <small>${formatPrice(l.unit)} / ks</small>
          <div class="qty"><button data-id="${l.wine.id}" data-q="-1" aria-label="Menej">−</button><output>${l.qty}</output><button data-id="${l.wine.id}" data-q="1" aria-label="Viac">+</button></div>
        </div>
        <strong>${formatPrice(l.total)}</strong>
      </div>`).join('')}
    ${missing > 0 ? `<div class="hint">Ešte ${formatPrice(missing)} a máš dopravu zadarmo 🚚</div>` : '<div class="hint">Doprava zadarmo ✓</div>'}
    ${summary(t)}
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

function summary(t) {
  return `
    <div class="sum">
      <div><span>Medzisúčet</span><span>${formatPrice(t.subtotal)}</span></div>
      <div><span>Doprava</span><span>${t.shipping ? formatPrice(t.shipping) : 'zadarmo'}</span></div>
      <div class="total"><span>Spolu</span><span>${formatPrice(t.total)}</span></div>
      <div><small>z toho DPH 23 %</small><small>${formatPrice(t.vat)}</small></div>
    </div>`;
}

function field(name, label, value, err, extra = '') {
  return `<div class="field ${err ? 'has-err' : ''}"><label for="f-${name}">${label}</label>
    <input id="f-${name}" name="${name}" value="${esc(value)}" ${extra}>${err ? `<span class="err">${esc(err)}</span>` : ''}</div>`;
}

function account(params) {
  const next = params.get('dalej');
  const forced = companyMode() && !isCompany(state.account);
  const a = accountDraft || (forced ? null : state.account) || { type: companyMode() ? 'company' : 'person', name: '', email: '', region: 'bratislava' };
  accountDraft = a;
  const errors = a._errors || {};
  const company = a.type === 'company';
  const registered = state.account && !a._editing && !forced;
  if (registered && !next) {
    const s = state.account;
    view.innerHTML = `
      <h1>Môj účet</h1>
      <div class="box">
        <div class="eyebrow">${s.demo ? 'Ukážkový firemný účet' : isCompany(s) ? 'Firemný zákazník' : 'Súkromná osoba'}</div>
        <p><strong>${esc(s.name)}</strong><br>${esc(s.email)}</p>
        ${isCompany(s) ? `<p>${esc(s.companyName)}<br>IČO ${esc(s.ico)} · DIČ ${esc(s.dic)}${s.icDph ? ` · IČ DPH ${esc(s.icDph)}` : ''}</p>
        <p>Prevádzka: ${esc(s.address || '–')}, ${esc(s.city || '')}<br>Rozvoz: ${esc(regionOf(s.region).label)}</p>` : ''}
      </div>
      ${isCompany(s) ? `<div class="hint hint--gold">Firemné ceny −${COMPANY_DISCOUNT * 100} % sú aktívne. Faktúru vystavíme na firmu.</div>` : ''}
      <button class="btn btn--ghost btn--block" data-edit>Upraviť údaje</button>
      <button class="btn btn--ghost btn--block" data-switch style="margin-top:10px">${companyMode() ? 'Nakupovať pre seba' : 'Nakupovať pre firmu'}</button>
      <p style="text-align:center"><button class="link" data-logout>Odhlásiť sa</button></p>
      <p class="demo-note">Ukážka: údaje sú uložené iba v tomto telefóne.</p>`;
    view.onclick = (e) => {
      if (e.target.closest('[data-edit]')) { accountDraft = { ...state.account, _editing: true }; account(params); }
      if (e.target.closest('[data-logout]')) { if (s.demo) state.orders = []; state.account = null; state.mode = null; accountDraft = null; b2bDraft = null; save(); toast('Odhlásené'); go('#/vitaj'); }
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
    <p style="color:var(--muted)">${forced ? 'Raz sa zaregistrujete a potom objednávate na pár ťuknutí.' : next ? 'Pred objednávkou potrebujeme pár údajov.' : 'Ako budete nakupovať?'}</p>
    <div class="seg" role="tablist" ${forced ? 'hidden' : ''}>
      <button type="button" class="${!company ? 'is-on' : ''}" data-type="person">Súkromná osoba</button>
      <button type="button" class="${company ? 'is-on' : ''}" data-type="company">Firma</button>
    </div>
    ${company ? `<div class="hint hint--gold">Firmy majú ceny −${COMPANY_DISCOUNT * 100} % a faktúru na IČO.</div>` : ''}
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
          <select id="f-region" name="region">${REGIONS.map((r) => `<option value="${r.id}" ${(a.region || 'bratislava') === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>
          <small>Podľa regiónu vám ukážeme dni, keď k vám ide naše auto.</small></div>` : ''}
      <button class="btn btn--block" type="submit">${state.account ? 'Uložiť' : 'Zaregistrovať sa'}</button>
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
      data.icDph = data.icDph.replace(/\s+/g, '').toUpperCase();
    }
    const wasEditing = Boolean(state.account) && !forced;
    state.account = data;
    state.mode = data.type === 'company' ? 'company' : 'person';
    accountDraft = null;
    save();
    toast(wasEditing ? 'Údaje uložené' : data.type === 'company' ? 'Vitajte! Firemné ceny sú aktívne.' : 'Vitaj v Pomfy!');
    go(next ? `#/${next}` : !wasEditing && data.type === 'company' ? '#/firma' : '#/ucet');
  };
}

function checkout() {
  const t = cartTotals(state.cart, wines, state.account);
  if (!t.lines.length) { location.hash = '#/kosik'; return; }
  if (!state.account) { location.hash = '#/ucet?dalej=objednavka'; return; }
  const a = state.account;
  view.innerHTML = `
    <a class="back" href="#/kosik">← Košík</a>
    <h1>Objednávka</h1>
    <div class="box">
      <div class="eyebrow">${isCompany(a) ? 'Faktúra' : 'Zákazník'}</div>
      ${isCompany(a)
        ? `<p>Faktúra bude vystavená na <strong>${esc(a.companyName)}</strong>, IČO ${esc(a.ico)}.</p>`
        : `<p><strong>${esc(a.name)}</strong><br>${esc(a.email)}</p>`}
    </div>
    <form id="co" novalidate>
      <h3>Doručenie</h3>
      ${field('street', 'Ulica a číslo', '', '', 'autocomplete="street-address" required')}
      <div class="two">
        ${field('zip', 'PSČ', '', '', 'inputmode="numeric" autocomplete="postal-code" required')}
        ${field('city', 'Mesto', '', '', 'autocomplete="address-level2" required')}
      </div>
      ${field('phone', 'Telefón', '', '', 'type="tel" autocomplete="tel" required')}
      <h3>Platba</h3>
      <div class="pay">
        <label><input type="radio" name="pay" value="card" checked> 💳 Karta</label>
        ${isCompany(a) ? '<label><input type="radio" name="pay" value="invoice"> 🧾 Na faktúru</label>' : '<label><input type="radio" name="pay" value="cod"> 📦 Dobierka</label>'}
      </div>
      ${summary(t)}
      <button class="btn btn--block" type="submit">Odoslať objednávku · ${formatPrice(t.total)}</button>
      <p class="demo-note">Ukážka: objednávka sa nikam neodošle a nič sa neplatí.</p>
    </form>`;
  view.onclick = null;
  document.getElementById('co').onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    let ok = true;
    for (const input of form.querySelectorAll('input[required]')) {
      const f = input.closest('.field');
      const bad = !input.value.trim();
      f.classList.toggle('has-err', bad);
      if (bad) ok = false;
    }
    if (!ok) { toast('Doplň adresu doručenia'); return; }
    const num = `PMF-${Date.now().toString().slice(-8)}`;
    state.cart = {};
    save();
    location.hash = `#/hotovo/${num}`;
  };
}

function done(num) {
  view.innerHTML = `
    <div class="done">
      <div class="done__icon">🥂</div>
      <h1>Ďakujeme za objednávku!</h1>
      <p>Číslo objednávky</p>
      <p><code>${esc(num || '')}</code></p>
      <p>Potvrdenie pošleme na ${esc(state.account?.email || 'váš e-mail')}.${isCompany(state.account) ? ` Faktúru vystavíme na ${esc(state.account.companyName)}.` : ''}</p>
      <a class="btn" href="#/">Späť domov</a>
      <p class="demo-note">Toto je ukážka appky. Skutočná objednávka nevznikla.</p>
    </div>`;
  view.onclick = null;
}

// ---------- rozdvojka ----------
function welcome() {
  document.body.classList.add('no-tabs');
  view.innerHTML = `
    <section class="age welcome">
      <img src="img/logo.svg" alt="Pomfy">
      <h1>Ako u nás nakupujete?</h1>
      <button class="choice" data-mode="person">
        <span class="choice__icon">🍷</span>
        <span><strong>Pre seba</strong><small>Víno domov, sprievodca chuťou a e-shop</small></span>
      </button>
      <button class="choice" data-mode="company">
        <span class="choice__icon">🏪</span>
        <span><strong>Pre firmu</strong><small>Reštaurácia, vinotéka, hotel. Ceny bez DPH a rozvoz naším autom</small></span>
      </button>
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

// ---------- firemná objednávka ----------
const DAY_SHORT = ['ne', 'po', 'ut', 'st', 'št', 'pi', 'so'];
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'máj', 'jún', 'júl', 'aug', 'sep', 'okt', 'nov', 'dec'];
const lastOrder = () => state.orders[0] || null;
const bottlesText = (n) => `${n} ${n === 1 ? 'fľaša' : n >= 2 && n <= 4 ? 'fľaše' : 'fliaš'}`;

function ensureDraft() {
  if (!b2bDraft) b2bDraft = prefill(lastOrder(), wines);
}

function addToOrder(id, qty) {
  ensureDraft();
  b2bDraft[id] = clampQty((b2bDraft[id] || 0) + qty);
  toast(`Do objednávky: +${bottlesText(qty)}`);
}

// V deme sa firma neregistruje: prihlási sa ukážková Pomfy Demo s.r.o. s jednou doručenou objednávkou.
function enterDemoCompany() {
  if (isCompany(state.account)) return;
  state.account = { ...DEMO_COMPANY };
  if (!state.orders.length) state.orders = [demoOrder(wines, new Date())];
  b2bDraft = null;
}

function requireCompany() {
  if (!isCompany(state.account)) { enterDemoCompany(); save(); }
  return true;
}

function upcoming() {
  const today = isoDate(new Date());
  return state.orders.filter((o) => o.slot.date >= today).sort((a, b) => a.slot.date.localeCompare(b.slot.date));
}

function bcard(w, lastQty) {
  const t = taste[w.slug];
  const sold = w.inStock === false;
  const qty = b2bDraft[w.id] || 0;
  return `
    <article class="bcard ${sold ? 'is-sold' : ''} ${qty ? 'has-qty' : ''}" data-card="${w.id}">
      <a class="bcard__img" href="#/vino/${w.slug}"><img src="${esc(w.image)}" alt="" loading="lazy"></a>
      <div class="bcard__body">
        <a class="bcard__name" href="#/vino/${w.slug}">${esc(shortName(w.name))}</a>
        <div class="bcard__meta">${t ? `${COLOR[t.color]} · ${SWEET[t.sweetness].toLowerCase()} · ${BODY[t.body].toLowerCase()} telo` : ''}</div>
        ${t ? `<p class="bcard__pitch">Ponúknite k: ${t.foods.map((f) => FOOD[f]).join(', ')}<br>Podávať pri ${servingTemp(t)}</p>` : ''}
        <div class="bcard__price"><strong>${formatPrice(netPrice(w, state.account))}</strong> bez DPH / fľ.
          <span class="stock ${sold ? 'stock--out' : ''}">${sold ? 'Vypredané' : 'Skladom'}</span></div>
        ${sold ? '' : `
        <div class="bcard__qty">
          <div class="qty"><button data-step="-1" data-id="${w.id}" aria-label="O kartón menej">−</button><input data-qty="${w.id}" value="${qty || ''}" placeholder="0" inputmode="numeric" pattern="[0-9]*" aria-label="Počet fliaš"><button data-step="1" data-id="${w.id}" aria-label="O kartón viac">+</button></div>
          <small>${lastQty ? `naposledy ${lastQty} ks` : `po ${CARTON} ks`}</small>
        </div>`}
      </div>
    </article>`;
}

function updateBar() {
  const t = orderTotals(b2bDraft, wines, state.account);
  const b = document.getElementById('obBottles');
  if (!b) return;
  b.textContent = t.bottles ? bottlesText(t.bottles) : 'Zatiaľ nič';
  document.getElementById('obSum').textContent = t.bottles ? `${formatPrice(t.net)} bez DPH · ${formatPrice(t.gross)} s DPH` : 'Zadajte počty fliaš';
  document.getElementById('obGo').disabled = !t.bottles;
}

function firmaHome() {
  if (!requireCompany()) return;
  ensureDraft();
  const a = state.account;
  const last = lastOrder();
  const lastItems = last?.items || {};
  const region = regionOf(a.region);
  const next = upcoming()[0];
  const mine = wines.filter((w) => lastItems[w.id]).sort((x, y) => lastItems[y.id] - lastItems[x.id]);
  const rest = wines.filter((w) => !lastItems[w.id]).sort((x, y) => (x.inStock === false) - (y.inStock === false));
  document.body.classList.add('has-obar');
  view.innerHTML = `
    <section class="bhero">
      <div class="eyebrow">Firemná objednávka${a.demo ? ' · demo účet' : ''}</div>
      <h1>${esc(a.companyName)}</h1>
      <p>${esc(a.city || '')} · rozvoz ${region.days.map((d) => DAY_SHORT[d]).join(' a ')}, objednávky do 14:00 deň vopred</p>
      ${next ? `<div class="bhero__next">🚚 Najbližší rozvoz <strong>${formatWhen(next.slot.date)}</strong>, ${esc(next.slot.window)}</div>` : ''}
      ${last ? `<div class="bhero__last"><span>Posledná objednávka<br><strong>${bottlesText(last.bottles || 0)} · ${formatDay(last.slot.date)}</strong></span><button class="btn btn--gold" data-repeat>Zopakovať</button></div>` : ''}
    </section>
    ${last ? '<div class="hint hint--gold">Počty sú predvyplnené podľa poslednej objednávky. Stačí ich upraviť.</div>' : '<div class="hint hint--gold">Prvá objednávka: pri víne zvoľte počet fliaš. Tlačidlá + a − pridávajú po kartónoch (6 ks).</div>'}
    ${mine.length ? `<h2>Vaše vína</h2>${mine.map((w) => bcard(w, lastItems[w.id])).join('')}<h2>Ďalšie z ponuky</h2>` : '<h2>Ponuka vín</h2>'}
    ${rest.map((w) => bcard(w, 0)).join('')}
    <p style="text-align:center"><button class="link" data-reset>Vynulovať počty</button></p>
    <div class="obar">
      <div><strong id="obBottles"></strong><small id="obSum"></small></div>
      <button class="btn btn--gold" id="obGo" data-go>Vybrať termín →</button>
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
  if (!requireCompany()) return;
  ensureDraft();
  const t = orderTotals(b2bDraft, wines, state.account);
  if (!t.bottles) { go('#/firma'); return; }
  const a = state.account;
  const slots = deliverySlots(a.region, new Date());
  if (!slots.length) { view.innerHTML = '<div class="empty"><span>📅</span>Momentálne nie sú voľné termíny. Zavolajte nám.</div>'; return; }
  let day = slots.find((s) => s.date === pickedSlot?.date) || slots[0];
  if (!pickedSlot || pickedSlot.date !== day.date || !day.windows.find((w) => w.label === pickedSlot.window && w.free)) {
    pickedSlot = { date: day.date, window: day.windows.find((w) => w.free).label };
  }
  view.innerHTML = `
    <a class="back" href="#/firma">← Objednávka</a>
    <div class="eyebrow">Rezervácia rozvozu</div>
    <h1>Kedy vám víno privezieme?</h1>
    <p class="muted">Na adresu ${esc(a.address)}, ${esc(a.city)} · ${esc(regionOf(a.region).label)}</p>
    <div class="days" id="days">
      ${slots.map((s) => {
        const [, m, d] = s.date.split('-').map(Number);
        const freeCount = s.windows.filter((w) => w.free).length;
        return `<button class="day ${s.date === day.date ? 'is-on' : ''}" data-date="${s.date}">
          <small>${DAY_SHORT[s.weekday]}</small><strong>${d}</strong><small>${MONTH_SHORT[m - 1]}</small>
          <i class="${freeCount === 2 ? 'full' : 'half'}"></i></button>`;
      }).join('')}
    </div>
    <h3 class="cap">${formatDay(day.date)}</h3>
    <div class="windows">
      ${day.windows.map((w) => `<button class="win ${pickedSlot.window === w.label ? 'is-on' : ''}" data-win="${esc(w.label)}" ${w.free ? '' : 'disabled'}>
        <span class="win__icon">${w.free ? '🚚' : '⛔'}</span><span><strong>${esc(w.label)}</strong><small>${w.free ? (w.label.startsWith('8') ? 'doobeda' : 'poobede') : 'obsadené'}</small></span></button>`).join('')}
    </div>
    <div class="sum">
      ${t.lines.map((l) => `<div><span>${l.qty}× ${esc(shortName(l.wine.name))}</span><span>${formatPrice(l.unitNet * l.qty)}</span></div>`).join('')}
      <div class="total"><span>Spolu bez DPH</span><span>${formatPrice(t.net)}</span></div>
      <div><small>DPH 23 %</small><small>${formatPrice(t.vat)}</small></div>
      <div><strong>S DPH</strong><strong>${formatPrice(t.gross)}</strong></div>
      <div><small>Rozvoz</small><small>zadarmo · platba faktúrou, splatnosť 14 dní</small></div>
    </div>
    <button class="btn btn--block" data-confirm>Potvrdiť: ${formatWhen(day.date)}, ${esc(pickedSlot.window)}</button>
    <p class="demo-note">Ukážka: objednávka sa nikam neodošle.</p>`;
  view.querySelector?.('.day.is-on')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  view.onclick = (e) => {
    const d = e.target.closest('[data-date]');
    if (d) { pickedSlot = { date: d.dataset.date }; firmaTermin(); return; }
    const w = e.target.closest('[data-win]');
    if (w && !w.disabled) { pickedSlot = { ...pickedSlot, window: w.dataset.win }; firmaTermin(); return; }
    if (e.target.closest('[data-confirm]')) {
      const items = Object.fromEntries(t.lines.map((l) => [l.wine.id, l.qty]));
      const order = { id: `PMF-${Date.now().toString().slice(-8)}`, items, slot: { ...pickedSlot }, createdAt: new Date().toISOString(), bottles: t.bottles, gross: t.gross, net: t.net };
      state.orders = [order, ...state.orders].slice(0, 30);
      b2bDraft = null;
      pickedSlot = null;
      save();
      go(`#/firma/hotovo/${order.id}`);
    }
  };
}

function icsHref(order, a) {
  const [h1, m1, h2, m2] = order.slot.window.match(/\d+/g).map((x) => x.padStart(2, '0'));
  const d = order.slot.date.replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pomfy//Rozvoz//SK', 'BEGIN:VEVENT', `UID:${order.id}@pomfy`,
    `DTSTART:${d}T${h1}${m1}00`, `DTEND:${d}T${h2}${m2}00`, `SUMMARY:Rozvoz vína Pomfy (${bottlesText(order.bottles)})`,
    `LOCATION:${(a.address || '').replace(/,/g, '\\,')}\\, ${a.city || ''}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

function firmaDone(id) {
  if (!requireCompany()) return;
  const o = state.orders.find((x) => x.id === id);
  if (!o) { go('#/firma'); return; }
  const a = state.account;
  view.innerHTML = `
    <div class="done">
      <div class="done__icon">🚚</div>
      <h1>Objednávka je prijatá</h1>
      <div class="slotcard">
        <small>Zavezieme</small>
        <strong>${formatWhen(o.slot.date)}</strong>
        <span>${esc(o.slot.window)}</span>
        <p>${esc(a.companyName)}<br>${esc(a.address)}, ${esc(a.city)}</p>
      </div>
      <p>Zavezieme ${formatWhen(o.slot.date)} medzi ${esc(o.slot.window)} na adresu ${esc(a.address)}, ${esc(a.city)}.
        ${bottlesText(o.bottles)} za ${formatPrice(o.gross)} s DPH. Faktúru so splatnosťou 14 dní pošleme na ${esc(a.email)}.</p>
      <p>Číslo objednávky <code>${esc(o.id)}</code></p>
      <a class="btn btn--block" href="${icsHref(o, a)}" download="pomfy-rozvoz.ics">📅 Pridať do kalendára</a>
      <a class="btn btn--ghost btn--block" href="#/firma/rozvozy" style="margin-top:10px">Moje rozvozy</a>
      <p class="demo-note">Toto je ukážka appky. Skutočná objednávka nevznikla.</p>
    </div>`;
}

function firmaRozvozy() {
  if (!requireCompany()) return;
  const today = isoDate(new Date());
  const list = [...state.orders].sort((x, y) => y.slot.date.localeCompare(x.slot.date));
  view.innerHTML = `
    <h1>Rozvozy</h1>
    ${list.length ? list.map((o) => {
      const [, m, d] = o.slot.date.split('-').map(Number);
      const future = o.slot.date >= today;
      return `<article class="delivery ${future ? 'is-future' : ''}">
        <div class="delivery__date"><strong>${d}</strong><small>${MONTH_SHORT[m - 1]}</small></div>
        <div>
          <span class="chip-status ${future ? '' : 'chip-status--done'}">${future ? 'Naplánované' : 'Doručené'}</span>
          <div class="cap"><strong>${formatDay(o.slot.date)}</strong>, ${esc(o.slot.window)}</div>
          <small>${bottlesText(o.bottles)} · ${formatPrice(o.gross)} s DPH · ${esc(o.id)}</small>
        </div>
        <button class="btn btn--ghost" data-again="${esc(o.id)}">Znova</button>
      </article>`;
    }).join('') : '<div class="empty"><span>🚚</span>Zatiaľ žiadne rozvozy.<br><br><a class="btn" href="#/firma">Prvá objednávka</a></div>'}`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-again]');
    if (!b) return;
    b2bDraft = prefill(state.orders.find((o) => o.id === b.dataset.again), wines);
    go('#/firma');
  };
}

// ---------- router ----------
function go(hash) {
  if (location.hash === hash) route(); else location.hash = hash;
}

function route() {
  view.onclick = null;
  view.oninput = null;
  view.onchange = null;
  document.body.classList.remove('has-obar');
  if (!state.age) { ageGate(); return; }
  const { parts, params } = parseHash();
  let [page, arg, arg2] = parts;
  if (!state.mode || page === 'vitaj') { welcome(); return; }
  document.body.classList.remove('no-tabs');
  if (companyMode() && (!page || page === 'kosik' || page === 'objednavka')) page = 'firma';
  if (!companyMode() && page === 'firma') page = undefined;
  activeTab = page === 'firma' ? (arg === 'rozvozy' ? 'rozvozy' : 'firma')
    : { chut: 'chut', vysledok: 'chut', obchod: 'obchod', vino: 'obchod', kosik: 'kosik', objednavka: 'kosik', ucet: 'ucet' }[page] || 'home';
  updateChrome();
  if (page !== 'ucet') accountDraft = null;
  switch (page) {
    case 'firma':
      if (arg === 'termin') firmaTermin();
      else if (arg === 'hotovo') firmaDone(arg2);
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
    default: home();
  }
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

async function start() {
  try {
    const [p, t] = await Promise.all([fetch('data/products.json').then((r) => r.json()), fetch('data/taste.json').then((r) => r.json())]);
    wines = p;
    taste = t;
  } catch {
    view.innerHTML = '<div class="empty"><span>📡</span>Nepodarilo sa načítať vína. Skontroluj pripojenie a skús znova.</div>';
    return;
  }
  updateChrome();
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}

start();
