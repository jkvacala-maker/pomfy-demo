// Pomfy ukážka: hash router a obrazovky.
import { QUESTIONS, recommend } from './recommend.js';
import { cartTotals, formatPrice, isCompany, unitPrice, validateAccount, FREE_SHIPPING_FROM, COMPANY_DISCOUNT } from './shop.js';
import { loadState, saveState } from './store.js';

const view = document.getElementById('view');
const state = loadState();
let wines = [];
let taste = {};
const quiz = { step: 0, answers: {} };
let accountDraft = null;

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
  const unit = unitPrice(wine, state.account);
  const was = Math.max(wine.regularPrice, wine.price);
  return `<span class="price">${formatPrice(unit)}${was > unit ? `<s>${formatPrice(was)}</s>` : ''}</span>`;
}

function updateChrome() {
  const count = Object.values(state.cart).reduce((a, b) => a + b, 0);
  const badge = document.getElementById('cartCount');
  badge.hidden = count === 0;
  badge.textContent = count;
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
  let qty = 1;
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
        <div class="qty"><button data-q="-1" aria-label="Menej">−</button><output id="qty">1</output><button data-q="1" aria-label="Viac">+</button></div>
        <button class="btn" data-add>Do košíka</button>
      </div>`}
      ${w.description ? `<details class="desc" open><summary>O víne</summary><p>${esc(w.description)}</p></details>` : ''}
    </div>`;
  view.onclick = (e) => {
    const q = e.target.closest('[data-q]');
    if (q) { qty = Math.max(1, Math.min(48, qty + Number(q.dataset.q))); document.getElementById('qty').textContent = qty; }
    if (e.target.closest('[data-add]')) addToCart(w.id, qty);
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
  const a = accountDraft || state.account || { type: 'person', name: '', email: '' };
  accountDraft = a;
  const errors = a._errors || {};
  const company = a.type === 'company';
  const registered = state.account && !a._editing;
  if (registered && !next) {
    const s = state.account;
    view.innerHTML = `
      <h1>Môj účet</h1>
      <div class="box">
        <div class="eyebrow">${isCompany(s) ? 'Firemný zákazník' : 'Súkromná osoba'}</div>
        <p><strong>${esc(s.name)}</strong><br>${esc(s.email)}</p>
        ${isCompany(s) ? `<p>${esc(s.companyName)}<br>IČO ${esc(s.ico)} · DIČ ${esc(s.dic)}${s.icDph ? ` · IČ DPH ${esc(s.icDph)}` : ''}</p>` : ''}
      </div>
      ${isCompany(s) ? `<div class="hint hint--gold">Firemné ceny −${COMPANY_DISCOUNT * 100} % sú aktívne. Faktúru vystavíme na firmu.</div>` : ''}
      <button class="btn btn--ghost btn--block" data-edit>Upraviť údaje</button>
      <p style="text-align:center"><button class="link" data-logout>Odhlásiť sa</button></p>
      <p class="demo-note">Ukážka: údaje sú uložené iba v tomto telefóne.</p>`;
    view.onclick = (e) => {
      if (e.target.closest('[data-edit]')) { accountDraft = { ...state.account, _editing: true }; account(params); }
      if (e.target.closest('[data-logout]')) { state.account = null; accountDraft = null; save(); toast('Odhlásené'); account(params); }
    };
    return;
  }
  view.innerHTML = `
    <h1>${state.account ? 'Upraviť účet' : 'Registrácia'}</h1>
    <p style="color:var(--muted)">${next ? 'Pred objednávkou potrebujeme pár údajov.' : 'Ako budete nakupovať?'}</p>
    <div class="seg" role="tablist">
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
        ${field('icDph', 'IČ DPH (nepovinné)', a.icDph, errors.icDph, 'placeholder="SK1234567890"')}` : ''}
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
    const wasEditing = Boolean(state.account);
    state.account = data;
    accountDraft = null;
    save();
    toast(wasEditing ? 'Údaje uložené' : data.type === 'company' ? 'Vitajte! Firemné ceny sú aktívne.' : 'Vitaj v Pomfy!');
    location.hash = next ? `#/${next}` : '#/ucet';
    if (!next) account(new URLSearchParams());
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

// ---------- router ----------
function route() {
  if (!state.age) { ageGate(); return; }
  const { parts, params } = parseHash();
  const [page, arg] = parts;
  const tab = { chut: 'chut', vysledok: 'chut', obchod: 'obchod', vino: 'obchod', kosik: 'kosik', objednavka: 'kosik', ucet: 'ucet' }[page] || 'home';
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('is-active', a.dataset.tab === tab));
  if (page !== 'ucet') accountDraft = null;
  view.onclick = null;
  switch (page) {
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
