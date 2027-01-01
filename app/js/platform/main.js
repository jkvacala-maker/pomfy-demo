// Vínna platforma: prihlásenie, vinárstva, nákup (osoba / firma), objednávky. Winery Staff je v staff.js.
import { createApi, parseAuthHash, authError } from './api.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import * as M from './model.js';
import { esc, field, select, formData, toast, errorBox, STATUS_CLASS, ICON, TYPE, copyBox, copy, share, mailto } from './ui.js';
import { renderStaff } from './staff.js';
import * as D from './data.js';
import { cartTotals, configurePricing, formatPrice } from '../shop.js';
import { orderTotals, CARTON, netPrice, step, clampQty } from '../b2b.js';
import { deliverySlots, pickupSlots, formatDay, formatWhen } from '../delivery.js';
import { statusLabel } from '../orders.js';

export const api = createApi({ url: SUPABASE_URL, key: SUPABASE_KEY });
const BASE = `${location.origin || ''}${location.pathname || '/'}`;
const view = document.getElementById('view');
const PENDING = 'vp.pending';

const S = { user: null, profile: null, access: [], links: [], orgs: [], platformAdmin: false, loaded: false };
const ui = { fulfil: {}, date: {}, window: {}, codeFor: '' };

const mem = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const asKey = (slug) => `vp.as.${slug}`;
const cartKey = (slug, as) => `vp.cart.${slug}.${as}`;
// Košíky a voľba „Nakupujem ako“ patria prihlásenej osobe: pri odhlásení ich zmažeme.
function forgetLocal() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('vp.cart.') || k.startsWith('vp.as.')) localStorage.removeItem(k);
  } catch { /* bez úložiska nie je čo mazať */ }
}

export function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

// Načítanie profilu a prístupov ---------------------------------------------------------
async function loadMe() {
  S.user = api.auth.user();
  if (!S.user) { Object.assign(S, { profile: null, access: [], links: [], orgs: [], platformAdmin: false, loaded: true }); return; }
  Object.assign(S, await D.me(api, S.user.id));
  S.loaded = true;
}
const linkFor = (wineryId, as) => S.links.find((l) => l.winery_id === wineryId && (as === 'me' ? l.user_id === S.user.id && !l.org_id : l.org_id === as));

// Vzhľad podľa vinárstva --------------------------------------------------------------------
function brand(w) {
  const root = document.documentElement.style;
  root.setProperty('--wine', w?.color_main || '#4a1626');
  root.setProperty('--gold', w?.color_accent || '#b08d57');
  const logo = document.getElementById('logo');
  logo.innerHTML = w ? (w.logo_path && /^https?:|^\.\.?\//.test(w.logo_path) ? `<img src="${esc(w.logo_path)}" alt="${esc(w.short_name)}">` : `<span class="top__name">${esc(w.short_name)}</span>`) : '<span class="top__name">Vínna platforma</span>';
  logo.href = w ? `#/v/${w.slug}` : '#/';
}

const TABS = {
  shop: [['domov', '#/', '🏠', 'Domov'], ['objednavky', '#/objednavky', '📦', 'Objednávky'], ['firmy', '#/firmy', '🏢', 'Firmy'], ['ucet', '#/ucet', '👤', 'Účet']],
};
export function tabs(items, active) {
  const nav = document.getElementById('tabs');
  nav.innerHTML = items.map(([id, href, icon, label]) => `<a href="${href}" class="${id === active ? 'is-active' : ''}"><span>${icon}</span>${label}</a>`).join('');
  nav.classList.toggle('is-4', items.length === 4);
  nav.classList.toggle('is-5', items.length === 5);
  document.body.classList.toggle('no-tabs', !items.length);
}

// Prihlásenie -------------------------------------------------------------------------------------
let loginNotice = '';
function login(params) {
  brand(null);
  tabs([], '');
  const email = params.get('email') || '';
  view.innerHTML = `
    <section class="welcome">
      <div class="eyebrow">Vínna platforma · pilot</div>
      <h1>Prihlásenie</h1>
      <p class="muted">Bez hesla: pošleme vám e-mail s prihlasovacím odkazom.</p>
      ${loginNotice ? `<p class="notice notice--err" role="alert">${esc(loginNotice)}</p>` : ''}
      ${email ? `
        <form id="code" novalidate>
          <p>E-mail sme poslali na <strong>${esc(email)}</strong>. Kliknite na odkaz v e-maile, otvorte ho v tomto prehliadači. Ak e-mail obsahuje kód, môžete ho zadať sem.</p>
          ${field('code', 'Kód z e-mailu', '', { extra: 'inputmode="numeric" autocomplete="one-time-code" required' })}
          <button class="btn btn--block" type="submit">Prihlásiť sa</button>
          <a class="btn btn--ghost btn--block" href="#/prihlasenie">Iný e-mail</a>
        </form>` : `
        <form id="mail" novalidate>
          ${field('email', 'E-mail', '', { type: 'email', extra: 'autocomplete="email" required' })}
          <button class="btn btn--block" type="submit">Poslať kód</button>
        </form>`}
      <p class="demo-note">Pilot: prihlásenie zatiaľ funguje len pre pozvaných testerov.</p>
    </section>`;
  const mail = document.getElementById('mail');
  if (mail) mail.onsubmit = async (e) => {
    e.preventDefault();
    const value = String(formData(e.target).email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { toast('Zadajte platný e-mail'); return; }
    try {
      await api.auth.sendCode(value, BASE);
      loginNotice = '';
      go(`#/prihlasenie?email=${encodeURIComponent(value)}`);
    } catch (err) { toast(authError(err.message) || err.message); }
  };
  const code = document.getElementById('code');
  if (code) code.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api.auth.verify(email, formData(e.target).code);
      await afterLogin();
    } catch (err) { toast(authError(err.message) || err.message); }
  };
}

// Odkaz testovacieho účtu: odhlási doterajšieho používateľa, prihlási demo osobu a otvorí cieľ (t=…).
async function demoLogin(params) {
  const target = params.get('t') || '#/';
  try {
    if (S.user) await api.auth.signOut();
    forgetLocal();
    await api.auth.password(params.get('e') || '', params.get('p') || '');
    history.replaceState?.(null, '', `${location.pathname || ''}${target}`);
    await loadMe();
    if (location.hash !== target) location.hash = target; else route();
  } catch (err) {
    loginNotice = `Testovací odkaz nefunguje: ${authError(err.message) || err.message}`;
    go('#/prihlasenie');
  }
}

async function afterLogin() {
  await loadMe();
  const pending = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  go(pending || '#/');
}

function needLogin() {
  sessionStorage.setItem(PENDING, location.hash);
  go('#/prihlasenie');
}

// Domov ----------------------------------------------------------------------------------------------
function wineryCard(w, note = '') {
  return `<a class="box wcard" href="#/v/${esc(w.slug)}" style="--c:${esc(w.color_main || '#4a1626')}">
    <strong>${esc(w.name)}</strong>${note ? `<small>${note}</small>` : ''}</a>`;
}

const ACCESS_TEXT = { approved: 'Prístup schválený', pending: 'Prístup požiadaný', blocked: 'Prístup zablokovaný' };

async function home() {
  brand(null);
  tabs(TABS.shop, 'domov');
  const pub = await D.publicWineries(api);
  const mine = new Map();
  for (const l of S.links) if (l.wineries) mine.set(l.winery_id, { w: l.wineries, links: [...(mine.get(l.winery_id)?.links || []), l] });
  const others = pub.filter((w) => !mine.has(w.id) && !S.access.find((a) => a.winery_id === w.id));
  const linkNote = (l) => {
    const who = l.org_id ? `${esc(S.orgs.find((o) => o.id === l.org_id)?.name || 'Firma')}: ` : '';
    const rate = l.status === 'approved' ? M.rateFor(l, l.wineries, !!l.org_id) : 0;
    return `${who}${ACCESS_TEXT[l.status] || l.status}${rate ? ` · <b class="disc">zľava ${M.pct(rate)}</b>` : ''}`;
  };
  view.innerHTML = `
    <section class="hero">
      <div class="eyebrow">Vínna platforma</div>
      <h1>Dobrý deň${S.profile?.name ? `, ${esc(S.profile.name.split(' ')[0])}` : ''}</h1>
    </section>
    ${S.profile?.name ? '' : `<form id="prof" class="box" novalidate>
      <strong>Ako sa voláte?</strong><p class="muted">Meno uvidí vinárstvo pri vašej objednávke.</p>
      ${field('name', 'Meno a priezvisko', '', { extra: 'autocomplete="name" required' })}
      ${field('phone', 'Telefón', '', { type: 'tel', extra: 'autocomplete="tel"' })}
      <button class="btn btn--block" type="submit">Uložiť</button></form>`}
    ${S.access.length ? `<h2>Winery Staff</h2>${S.access.map((a) => `<a class="box wcard wcard--staff" href="#/admin/${esc(a.slug)}"><strong>${esc(a.name)}</strong><small>Správa vinárstva · ${a.role === 'owner' ? 'owner' : 'staff'}</small></a>`).join('')}` : ''}
    ${S.platformAdmin ? '<a class="box wcard" href="#/platforma"><strong>Správa platformy</strong><small>Nové vinárstvo a pozvánka pre jeho ownera</small></a>' : ''}
    <h2>Moje vinárstva</h2>
    ${mine.size ? [...mine.values()].map(({ w, links }) => wineryCard(w, links.map(linkNote).join(' · '))).join('') : '<p class="muted">Zatiaľ žiadne. Pridajte sa k verejnému vinárstvu nižšie alebo zadajte kód.</p>'}
    <h2>Pridať vinárstvo</h2>
    <details class="box fold" ${mine.size ? '' : 'open'}>
      <summary>Vybrať zo zoznamu <small>${others.length ? `${others.length} ${others.length === 1 ? 'vinárstvo' : others.length < 5 ? 'vinárstva' : 'vinárstiev'}` : 'všetky už máte'}</small></summary>
      ${others.length ? others.map((w) => `<div class="wrow" style="--c:${esc(w.color_main || '#4a1626')}">
        <a href="#/v/${esc(w.slug)}"><strong>${esc(w.name)}</strong>${w.city ? `<small>${esc(w.city)}</small>` : ''}</a>
        <button class="btn btn--sm" type="button" data-add="${esc(w.slug)}">Pridať</button></div>`).join('') : '<p class="muted">Všetky verejné vinárstva už máte medzi svojimi.</p>'}
    </details>
    <details class="box fold">
      <summary>Mám kód vinárstva <small>od vinárstva</small></summary>
      <form id="join" class="codeform" novalidate>
        ${field('code', 'Kód vinárstva', '', { extra: 'autocapitalize="characters" autocomplete="off" placeholder="napr. VINO2026"' })}
        <button class="btn btn--sm" type="submit">Pridať</button>
      </form>
    </details>`;
  const prof = document.getElementById('prof');
  if (prof) prof.onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    if (!String(d.name || '').trim()) { toast('Zadajte meno'); return; }
    try {
      await D.saveProfile(api, S.user.id, d);
      await loadMe();
      toast('Uložené');
      refresh();
    } catch (err) { toast(err.message); }
  };
  view.onclick = async (e) => {
    const add = e.target.closest('[data-add]');
    if (!add) return;
    add.disabled = true;
    if (!(await join(add.dataset.add, '', null))) add.disabled = false;
  };
  document.getElementById('join').onsubmit = async (e) => {
    e.preventDefault();
    const code = String(formData(e.target).code || '').trim();
    if (!code) { toast('Zadajte kód vinárstva'); return; }
    try {
      const r = await api.rpc('join_by_code', { p_code: code, p_org: null });
      await loadMe();
      toast(r.status === 'approved' ? 'Pridané. Môžete nakupovať.' : 'Žiadosť odoslaná, vinárstvo ju schváli.');
      go(`#/v/${r.slug}`);
    } catch (err) { toast(err.message); }
  };
}

async function join(slug, code, org) {
  if (!slug) { toast('Zadajte adresu vinárstva'); return false; }
  try {
    const link = await api.rpc('join_winery', { p_slug: slug, p_code: code || null, p_org: org || null });
    await loadMe();
    toast(link.status === 'approved' ? 'Pridané. Môžete nakupovať.' : 'Žiadosť odoslaná, vinárstvo ju schváli.');
    go(`#/v/${slug}`);
    return true;
  } catch (err) { toast(err.message); return false; }
}

// Vinárstvo a nákup ---------------------------------------------------------------------------------
async function loadWinery(slug) {
  const w = await D.wineryBySlug(api, slug);
  return w ? { w, ...(await D.catalog(api, w.id)) } : null;
}

/** Kto nakupuje, s akým vzťahom a zľavou. */
function buyer(data) {
  const slug = data.w.slug;
  let as = mem.get(asKey(slug), 'me');
  if (as !== 'me' && !S.orgs.find((o) => o.id === as)) as = 'me';
  const link = linkFor(data.w.id, as);
  const company = as !== 'me';
  const approved = link?.status === 'approved';
  const canOrder = company ? approved : link?.status !== 'blocked' && (approved || data.w.visibility === 'public');
  const rate = canOrder ? M.rateFor(link, data.w, company) : 0;
  return { as, link, company, approved, canOrder, rate, cart: mem.get(cartKey(slug, as), {}) };
}

function buyerSwitch(data, b) {
  if (!S.orgs.length) return '';
  const opts = [['me', '👤 Pre seba'], ...S.orgs.map((o) => [o.id, `🏢 ${o.name}`])];
  return `<div class="seg">${opts.map(([v, t]) => `<button type="button" class="${b.as === v ? 'is-on' : ''}" data-as="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
}

function accessNote(data, b) {
  const w = data.w;
  if (b.link?.status === 'blocked') return '<div class="notice notice--static">Prístup k tomuto vinárstvu je zablokovaný.</div>';
  if (b.company && !b.link) {
    return `<form id="reqorg" class="box" novalidate><strong>Firemný prístup</strong>
      <p class="muted">Firemné ceny, rozvoz a faktúru dostanete po schválení vinárstvom.</p>
      ${w.visibility === 'code' ? field('code', 'Kód vinárstva', '') : ''}
      ${w.visibility === 'invite' ? '<p class="muted">Toto vinárstvo pridáva odberateľov len na pozvánku. Kontaktujte ho.</p>' : '<button class="btn btn--block" type="submit">Požiadať o firemný prístup</button>'}</form>`;
  }
  if (b.company && b.link.status === 'pending') return '<div class="hint hint--gold">Vaša firma čaká na schválenie. Ako firma objednať zatiaľ nemôžete.</div>';
  if (!b.company && !b.canOrder) {
    return `<form id="reqme" class="box" novalidate><strong>Pridať sa k vinárstvu</strong>
      ${w.visibility === 'code' ? `${field('code', 'Kód vinárstva', '')}<button class="btn btn--block" type="submit">Pridať sa</button>` : '<p class="muted">Toto vinárstvo pridáva zákazníkov len na pozvánku.</p>'}</form>`;
  }
  return b.rate ? `<div class="hint hint--gold">Vaša zľava ${M.pct(b.rate)} sa uplatní na celú objednávku.</div>` : '';
}

const qtyStep = (b) => (b.company ? CARTON : 1);
// Plávajúci košík: drží sa vpravo dole nad záložkami, počet fliaš v odznaku.
const cartBar = (slug, count, canOrder) => (count && canOrder
  ? `<a class="cartfab" href="#/v/${esc(slug)}/kosik" aria-label="Košík, ${count} fliaš"><span class="cartfab__icon" aria-hidden="true">🛒</span><span class="cartfab__n">${count}</span></a>`
  : '');

async function shopScreen(slug) {
  const data = await loadWinery(slug);
  tabs(TABS.shop, 'domov');
  if (!data) { brand(null); view.innerHTML = '<div class="empty"><span>🍇</span>Vinárstvo sa nenašlo, alebo je len pre pozvaných.</div><a class="btn btn--ghost btn--block" href="#/">Domov</a>'; return; }
  brand(data.w);
  configurePricing(M.toSettings(data.w));
  const b = buyer(data);
  const count = Object.values(b.cart).reduce((s, q) => s + q, 0);
  view.innerHTML = `
    <section class="hero">
      <div class="eyebrow">${esc(data.w.city || 'Vinárstvo')}</div>
      <h1>${esc(data.w.name)}</h1>
      ${data.w.about ? `<p class="muted">${esc(data.w.about)}</p>` : ''}
    </section>
    ${buyerSwitch(data, b)}
    ${accessNote(data, b)}
    <div class="grid pgrid">${data.wines.map((w) => {
      const q = b.cart[w.id] || 0;
      const price = b.company ? `${formatPrice(netPrice(w, null, b.rate))} <small>bez DPH / fľ.</small>` : `${formatPrice(w.price)}${b.rate ? ` <small>−${M.pct(b.rate)} v košíku</small>` : ''}`;
      return `<article class="bcard">
        ${w.image ? `<img class="bcard__img" src="${esc(w.image)}" alt="" loading="lazy">` : '<div class="bcard__img bcard__img--none">🍷</div>'}
        <div class="bcard__meta"><div class="bcard__name">${esc(w.name)}</div>
          <div class="bcard__price">${price}</div>
          ${w.inStock ? (b.canOrder ? `<div class="bcard__qty"><div class="qty"><button type="button" data-dec="${w.id}" aria-label="Menej">−</button><output data-q="${w.id}">${q}</output><button type="button" data-inc="${w.id}" aria-label="Viac">+</button></div>${b.company ? '<small>po kartónoch (6 fl.)</small>' : ''}</div>` : '') : '<span class="tag tag--sold">Vypredané</span>'}
        </div></article>`;
    }).join('') || '<div class="empty"><span>🍾</span>Vinárstvo zatiaľ nepridalo žiadne víno.</div>'}</div>
    <div id="cartbar">${cartBar(slug, count, b.canOrder)}</div>`;
  view.onclick = async (e) => {
    const sw = e.target.closest('[data-as]');
    if (sw) { mem.set(asKey(slug), sw.dataset.as); refresh(); return; }
    const inc = e.target.closest('[data-inc]');
    const dec = e.target.closest('[data-dec]');
    if (inc || dec) {
      const id = (inc || dec).dataset.inc || (inc || dec).dataset.dec;
      const cur = b.cart[id] || 0;
      const next = b.company ? step(cur, inc ? 1 : -1) : clampQty(cur + (inc ? 1 : -1));
      if (next) b.cart[id] = next; else delete b.cart[id];
      mem.set(cartKey(slug, b.as), b.cart);
      // Len prepíšeme počet a košík: stránka ostane tam, kde zákazník je.
      const out = view.querySelector(`[data-q="${id}"]`);
      if (out) out.textContent = String(next || 0);
      const bar = document.getElementById('cartbar');
      if (bar) {
        bar.innerHTML = cartBar(slug, Object.values(b.cart).reduce((sum, x) => sum + x, 0), b.canOrder);
        bar.querySelector('.cartfab')?.classList.add(inc ? 'is-bump' : 'is-drop');
      }
    }
  };
  const reqorg = document.getElementById('reqorg');
  if (reqorg) reqorg.onsubmit = (e) => { e.preventDefault(); join(slug, formData(e.target).code, b.as); };
  const reqme = document.getElementById('reqme');
  if (reqme) reqme.onsubmit = (e) => { e.preventDefault(); join(slug, formData(e.target).code, null); };
}

const pickupHours = (slot) => slot.windows.flatMap((x) => M.hourSlots(x.label));
const pickHour = (key, slot) => { const all = pickupHours(slot); return all.includes(ui.window[key]) ? ui.window[key] : all[0]; };

function dayChooser(slots, selected) {
  return `<div class="days">${slots.map((s) => {
    const [, m, d] = s.date.split('-').map(Number);
    return `<button type="button" class="day ${s.date === selected ? 'is-on' : ''}" data-date="${s.date}"><small>${['ne', 'po', 'ut', 'st', 'št', 'pi', 'so'][s.weekday]}</small><strong>${d}</strong><small>${m}.</small></button>`;
  }).join('')}</div>`;
}

async function checkoutScreen(slug) {
  const data = await loadWinery(slug);
  if (!data) { go('#/'); return; }
  brand(data.w);
  tabs(TABS.shop, 'domov');
  const settings = M.toSettings(data.w);
  configurePricing(settings);
  const b = buyer(data);
  if (!b.canOrder) { go(`#/v/${slug}`); return; }
  const items = M.toItems(b.cart);
  const t = b.company ? orderTotals(items, data.wines, { type: 'company' }, b.rate) : cartTotals(items, data.wines, null, b.rate);
  if (!t.lines.length) { view.innerHTML = `<div class="empty"><span>🛒</span>Košík je prázdny.</div><a class="btn btn--block" href="#/v/${esc(slug)}">Späť na vína</a>`; return; }
  const now = new Date();
  const region = b.company && b.link?.region_id ? data.regions.find((r) => r.uuid === b.link.region_id) : null;
  const options = b.company ? [...(region ? [['delivery', '🚚 Rozvoz']] : []), ['pickup', '🏠 Odber']] : [['courier', '📦 Kuriér'], ['pickup', '🏠 Odber']];
  const key = `${slug}.${b.as}`;
  let type = ui.fulfil[key];
  if (!options.find(([v]) => v === type)) type = options[0][0];
  const slots = type === 'delivery'
    ? deliverySlots(region.id, now, 3, { regions: [region], cutoffHour: settings.cutoffHour }).map((s) => ({ ...s, windows: s.windows.map((x) => ({ ...x, free: true })) }))
    : type === 'pickup' ? pickupSlots(data.pickup, now, 14) : [];
  if (slots.length && !slots.find((s) => s.date === ui.date[key])) ui.date[key] = slots[0].date;
  const slot = slots.find((s) => s.date === ui.date[key]);
  const shipping = type === 'courier' ? t.shipping : 0;
  const gross = b.company ? t.gross : t.goods + shipping;
  view.innerHTML = `
    <a class="back" href="#/v/${esc(slug)}">← Vína</a>
    <h1>Objednávka</h1>
    <p class="muted">${b.company ? esc(S.orgs.find((o) => o.id === b.as)?.name) : 'Pre seba'} · ${esc(data.w.short_name)}</p>
    <div class="sum">${t.lines.map((l) => `<div class="line"><span class="line__name">${l.qty}× ${esc(l.wine.name)}</span><span>${formatPrice(l.total)}</span></div>`).join('')}
      ${t.discount ? `<div class="sum__disc"><span>Vaša zľava ${M.pct(t.discountRate)}</span><span>−${formatPrice(t.discount)}</span></div>` : ''}
      ${type === 'courier' ? `<div class="line"><span>Doprava</span><span>${shipping ? formatPrice(shipping) : 'zadarmo'}</span></div>` : ''}
      <div class="total"><span>Spolu s DPH</span><span>${formatPrice(gross)}</span></div></div>
    <div class="seg seg--fulfil">${options.map(([v, l]) => `<button type="button" class="${v === type ? 'is-on' : ''}" data-fulfil="${v}">${l}</button>`).join('')}</div>
    ${b.company && !region ? '<p class="muted">Rozvoz bude dostupný, keď vám vinárstvo priradí región.</p>' : ''}
    <form id="co" novalidate>
      ${type === 'courier' ? `${field('address', 'Ulica a číslo', S.profile?.address || '', { extra: 'autocomplete="street-address" required' })}${field('city', 'PSČ a mesto', S.profile?.city || '', { extra: 'autocomplete="address-level2" required' })}` : ''}
      ${type !== 'courier' ? (slots.length ? `${dayChooser(slots, ui.date[key])}
        ${type === 'delivery' ? select('window', 'Čas rozvozu', slot.windows.map((x) => [x.label, x.label]), ui.window[key])
          : `<div class="field"><span class="field__label cap">${formatDay(slot.date)} · kedy prídete?</span><div class="hours">${pickupHours(slot).map((h) => `<button type="button" class="hour ${h === pickHour(key, slot) ? 'is-on' : ''}" data-hour="${esc(h)}">${esc(h)}</button>`).join('')}</div></div>`}
        ${type === 'pickup' ? `<p class="muted">Adresa: ${esc(settings.address)}, ${esc(settings.city)}</p>` : `<p class="muted">Na adresu ${esc(S.orgs.find((o) => o.id === b.as)?.address)}, ${esc(S.orgs.find((o) => o.id === b.as)?.city)}</p>`}` : '<p class="muted">Najbližšie dni nie je voľný termín.</p>') : ''}
      ${field('phone', 'Telefón', S.profile?.phone || '', { type: 'tel', extra: 'autocomplete="tel"' })}
      ${field('note', 'Poznámka pre vinárstvo', '')}
      <p class="muted">${b.company ? 'Platba na faktúru.' : type === 'pickup' ? 'Platba pri odbere.' : 'Platba pri doručení.'}</p>
      <button class="btn btn--block" type="submit" ${type !== 'courier' && !slots.length ? 'disabled' : ''}>Odoslať objednávku · ${formatPrice(gross)}</button>
    </form>`;
  view.onclick = (e) => {
    const f = e.target.closest('[data-fulfil]');
    if (f) { ui.fulfil[key] = f.dataset.fulfil; refresh(); return; }
    const d = e.target.closest('[data-date]');
    if (d) { ui.date[key] = d.dataset.date; refresh(); return; }
    const h = e.target.closest('[data-hour]');
    if (h) {
      ui.window[key] = h.dataset.hour;
      for (const el of view.querySelectorAll('[data-hour]')) el.classList.toggle('is-on', el === h);
    }
  };
  document.getElementById('co').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    if (type === 'courier' && (!String(d.address || '').trim() || !String(d.city || '').trim())) { toast('Doplňte adresu'); return; }
    const fulfilment = { type, phone: d.phone || undefined, note: d.note || undefined };
    if (type === 'courier') Object.assign(fulfilment, { address: d.address, city: d.city });
    else Object.assign(fulfilment, { date: slot.date, window: type === 'delivery' ? d.window || slot.windows[0].label : pickHour(key, slot) });
    const btn = e.target.querySelector?.('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const o = await api.rpc('place_order', { p_winery: data.w.id, p_items: items, p_fulfilment: fulfilment, p_org: b.company ? b.as : null });
      mem.set(cartKey(slug, b.as), {});
      toast(`Objednávka ${o.number} odoslaná`);
      go(`#/o/${o.id}`);
    } catch (err) {
      toast(err.message);
      if (btn) btn.disabled = false;
    }
  };
}

// Objednávky zákazníka --------------------------------------------------------------------------------------
const myOrdersQuery = (extra = {}) => D.myOrders(api, S.user.id, S.orgs.map((o) => o.id), extra);

async function ordersScreen() {
  brand(null);
  tabs(TABS.shop, 'objednavky');
  const rows = await myOrdersQuery({ limit: 100 });
  view.innerHTML = `<h1>Objednávky</h1>${rows.length ? rows.map((r) => {
    const o = M.orderView(r);
    return `<a class="aorder" href="#/o/${esc(o.id)}">
      <div class="aorder__top"><strong>${esc(r.wineries?.short_name || '')} · ${esc(o.number)}</strong><span class="status ${STATUS_CLASS[o.status]}">${esc(o.status === 'cancelled' ? 'Zrušená' : statusLabel(o))}</span></div>
      <div class="aorder__when cap">${ICON[o.fulfilment.type]} ${TYPE[o.fulfilment.type]}${o.fulfilment.date ? ` · ${formatWhen(o.fulfilment.date)}` : ''}${o.customer.companyName ? ` · ${esc(o.customer.companyName)}` : ''}</div>
      <div class="aorder__meta"><span>${o.totals.bottles} fl. · ${formatPrice(o.totals.gross)}</span></div></a>`;
  }).join('') : '<div class="empty"><span>📭</span>Zatiaľ žiadna objednávka.</div>'}`;
}

const EVENT_TEXT = { new: 'Prijatá', preparing: 'Pripravuje sa', ready: 'Pripravená', shipped: 'Odoslaná', done: 'Vybavená', cancelled: 'Zrušená' };
export const timeline = (events) => `<ol class="timeline">${events.map((ev) => {
  const d = new Date(ev.at);
  return `<li class="is-done"><strong>${EVENT_TEXT[ev.status] || ev.status}</strong><small>${d.getDate()}. ${d.getMonth() + 1}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}${ev.note ? ` · ${esc(ev.note)}` : ''}</small></li>`;
}).join('')}</ol>`;

const when = (at) => { if (!at) return ''; const d = new Date(at); return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const progress = (steps) => `<ol class="otrack">${steps.map((s) => `<li class="otrack__step is-${s.state}">
  <span class="otrack__dot" aria-hidden="true">${s.state === 'done' ? '✓' : s.state === 'cancelled' ? '✕' : ''}</span>
  <span class="otrack__text"><strong>${esc(s.label)}</strong>${s.at ? `<small>${when(s.at)}</small>` : s.state === 'now' ? '<small>práve teraz</small>' : ''}</span></li>`).join('')}</ol>`;

async function orderScreen(id) {
  brand(null);
  tabs(TABS.shop, 'objednavky');
  const [rows, events] = await Promise.all([
    myOrdersQuery({ id: `eq.${id}` }),
    D.orderEvents(api, id),
  ]);
  const r = rows[0];
  if (!r) { view.innerHTML = '<div class="empty"><span>🔍</span>Objednávka sa nenašla.</div>'; return; }
  const o = M.orderView(r);
  const f = o.fulfilment;
  view.innerHTML = `
    <a class="back" href="#/objednavky">← Objednávky</a>
    <div class="eyebrow">${esc(r.wineries?.short_name || '')}</div>
    <h1>${esc(o.number)}</h1>
    ${progress(M.orderProgress(o.status, f.type, events))}
    ${o.cancelReason ? `<p class="muted">Dôvod zrušenia: ${esc(o.cancelReason)}</p>` : ''}
    <div class="box"><strong>${ICON[f.type]} ${TYPE[f.type]}</strong>
      <p>${f.date ? `${formatWhen(f.date)}${f.window ? `, ${esc(f.window)}` : ''}` : 'čo najskôr'}${f.address ? `<br>${esc(f.address)}, ${esc(f.city)}` : ''}</p></div>
    <div class="sum">${o.lines.map((l) => `<div class="line"><span class="line__name">${l.qty}× ${esc(l.name)}</span><span>${formatPrice(l.unit * l.qty)}</span></div>`).join('')}
      ${o.totals.discount ? `<div class="sum__disc"><span>Zľava ${M.pct(o.totals.discountRate)}</span><span>−${formatPrice(o.totals.discount)}</span></div>` : ''}
      ${o.totals.shipping ? `<div class="line"><span>Doprava</span><span>${formatPrice(o.totals.shipping)}</span></div>` : ''}
      <div class="total"><span>Spolu s DPH</span><span>${formatPrice(o.totals.gross)}</span></div></div>
    ${o.status === 'new' ? '<button class="btn btn--ghost btn--block" data-cancel>Zrušiť objednávku</button>' : ''}`;
  view.onclick = async (e) => {
    if (!e.target.closest('[data-cancel]')) return;
    try {
      await api.rpc('cancel_order', { p_order: id, p_reason: 'zrušené zákazníkom' });
      toast('Objednávka zrušená');
      refresh();
    } catch (err) { toast(err.message); }
  };
}

// Firmy -------------------------------------------------------------------------------------------------------
function firmsScreen(params) {
  brand(null);
  tabs(TABS.shop, 'firmy');
  const invite = params.get('pozvanka');
  view.innerHTML = `
    <h1>Firmy</h1>
    <p class="muted">Ak nakupujete pre reštauráciu, vinotéku alebo firmu, založte ju tu. Pri vinárstve potom zvolíte „Nakupujem pre firmu“.</p>
    ${invite ? copyBox('Pozvánka pre kolegu', invite, '', `Pozývam ťa do našej firmy vo Vínnej platforme, odkaz otvor a prihlás sa:`) : ''}
    ${S.orgs.map((o) => `<article class="box"><strong>${esc(o.name)}</strong><small class="muted"> · IČO ${esc(o.ico)} · ${o.role === 'owner' ? 'owner' : 'člen'}</small>
      <p class="muted">${esc(o.address)}, ${esc(o.city)}</p>
      ${o.role === 'owner' ? `<form class="inv" data-org="${esc(o.id)}" novalidate><div class="two">${field(`e-${o.id}`, 'Pozvať kolegu (e-mail)', '', { type: 'email' })}<button class="btn btn--ghost" type="submit">Pozvať</button></div></form>` : ''}
    </article>`).join('')}
    <form id="org" class="box" novalidate>
      <strong>Založiť firmu</strong>
      ${field('name', 'Názov firmy', '', { extra: 'required' })}
      <div class="two">${field('ico', 'IČO', '', { extra: 'inputmode="numeric" required' })}${field('dic', 'DIČ', '', { extra: 'inputmode="numeric"' })}</div>
      ${field('address', 'Adresa prevádzky', '', { extra: 'required' })}
      ${field('city', 'Mesto', '', { extra: 'required' })}
      <button class="btn btn--block" type="submit">Založiť</button>
    </form>`;
  document.getElementById('org').onsubmit = async (e) => {
    e.preventDefault();
    const v = M.validateOrg(formData(e.target));
    if (!v.ok) { toast(Object.values(v.errors)[0]); return; }
    try {
      await api.insert('organizations', v.value);
      await loadMe();
      toast('Firma založená');
      route();
    } catch (err) { toast(err.code === '23505' ? 'Firma s týmto IČO už existuje. Požiadajte jej ownera o pozvánku.' : err.message); }
  };
  for (const form of view.querySelectorAll('form.inv')) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const org = e.target.dataset.org;
      const email = String(formData(e.target)[`e-${org}`] || '').trim();
      try {
        const token = await api.rpc('create_invitation', { p_kind: 'org_member', p_email: email, p_winery: null, p_org: org, p_role: 'member' });
        go(`#/firmy?pozvanka=${encodeURIComponent(M.inviteLink(BASE, token))}`);
      } catch (err) { toast(err.message); }
    };
  }
}

// Účet -----------------------------------------------------------------------------------------------------------
function accountScreen() {
  brand(null);
  tabs(TABS.shop, 'ucet');
  view.innerHTML = `
    <h1>Účet</h1>
    <form id="prof" novalidate>
      ${field('email', 'E-mail (prihlasovací)', S.user.email || '', { type: 'email', extra: 'readonly' })}
      ${field('name', 'Meno a priezvisko', S.profile?.name || '', { extra: 'autocomplete="name"' })}
      ${field('phone', 'Telefón', S.profile?.phone || '', { type: 'tel', extra: 'autocomplete="tel"' })}
      ${field('address', 'Ulica a číslo', S.profile?.address || '', { extra: 'autocomplete="street-address"' })}
      ${field('city', 'PSČ a mesto', S.profile?.city || '', { extra: 'autocomplete="address-level2"' })}
      <p class="muted">Adresu predvyplníme pri doručení kuriérom.</p>
      <button class="btn btn--block" type="submit">Uložiť zmeny</button>
    </form>
    <div class="acct-sep"></div>
    <button class="btn btn--ghost btn--block" data-logout>Odhlásiť sa</button>
    <details class="box fold acct-del">
      <summary>Zmazať účet</summary>
      <form id="del" novalidate>
        <p class="muted">Vinárstvám ostanú objednávky bez vašich osobných údajov. Pre potvrdenie napíšte ZMAZAŤ.</p>
        ${field('confirm', 'Potvrdenie', '', { extra: 'autocomplete="off" placeholder="ZMAZAŤ"' })}
        <button class="btn btn--ghost btn--block btn--danger" type="submit">Zmazať účet natrvalo</button>
      </form>
    </details>`;
  document.getElementById('prof').onsubmit = async (e) => {
    e.preventDefault();
    const { email, ...d } = formData(e.target);
    try {
      await D.saveProfile(api, S.user.id, d);
      await loadMe();
      toast('Uložené');
    } catch (err) { toast(err.message); }
  };
  document.getElementById('del').onsubmit = async (e) => {
    e.preventDefault();
    if (String(formData(e.target).confirm || '').trim().toUpperCase() !== 'ZMAZAŤ') { toast('Napíšte ZMAZAŤ'); return; }
    try {
      await api.rpc('delete_account');
      await api.auth.signOut(); forgetLocal();
      await loadMe();
      toast('Účet je zmazaný');
      go('#/prihlasenie');
    } catch (err) { toast(err.message); }
  };
  view.onclick = async (e) => {
    if (!e.target.closest('[data-logout]')) return;
    await api.auth.signOut(); forgetLocal();
    await loadMe();
    go('#/prihlasenie');
  };
}

// Pozvánky a pridanie cez odkaz ------------------------------------------------------------------------------------
async function inviteScreen(token) {
  brand(null);
  tabs([], '');
  try {
    const res = await api.rpc('accept_invitation', { p_token: token });
    await loadMe();
    if (res.kind === 'winery_admin') {
      const a = S.access.find((x) => x.winery_id === res.winery_id);
      toast(`Vitajte v tíme ${a?.name || ''}`);
      go(a ? `#/admin/${a.slug}` : '#/');
    } else if (res.kind === 'org_member') {
      toast('Ste členom firmy');
      go('#/firmy');
    } else {
      const l = S.links.find((x) => x.winery_id === res.winery_id);
      toast('Pozvánka prijatá');
      go(l?.wineries ? `#/v/${l.wineries.slug}` : '#/');
    }
  } catch (err) {
    view.innerHTML = `<h1>Pozvánka</h1>${errorBox(err)}<a class="btn btn--block" href="#/">Domov</a>`;
  }
}

function joinScreen(slug, code) {
  brand(null);
  tabs([], '');
  view.innerHTML = `
    <h1>Pridať sa k vinárstvu</h1>
    <p class="muted">Vinárstvo: <strong>${esc(slug)}</strong></p>
    <button class="btn btn--block" data-join="me">👤 Pre seba</button>
    ${S.orgs.map((o) => `<button class="btn btn--ghost btn--block" data-join="${esc(o.id)}">🏢 Pre firmu ${esc(o.name)}</button>`).join('')}
    <p class="demo-note">Firmu najprv založte v záložke Firmy.</p>`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-join]');
    if (!b) return;
    const as = b.dataset.join;
    if (as !== 'me') mem.set(asKey(slug), as);
    join(slug, code, as === 'me' ? null : as);
  };
}

// Správa platformy -------------------------------------------------------------------------------------------------
async function platformScreen(params) {
  brand(null);
  tabs(TABS.shop, 'domov');
  if (!S.platformAdmin) { view.innerHTML = '<div class="empty"><span>🔒</span>Len pre správcu platformy.</div>'; return; }
  const link = params.get('pozvanka');
  const all = await api.select('wineries', { select: 'id,slug,name,visibility', order: 'name' });
  view.innerHTML = `
    <h1>Správa platformy</h1>
    ${link ? copyBox('Pozvánka pre ownera vinárstva', link, mailto(params.get('email') || '', 'Pozvánka do Vínnej platformy', `Dobrý deň,\n\nposielame pozvánku na správu vinárstva: ${link}\n\nOdkaz otvorte a prihláste sa týmto e-mailom.`), 'Pozvánka na správu vinárstva vo Vínnej platforme:') : ''}
    <h2>Vinárstva</h2>
    ${all.map((x) => `<form class="box owinv" data-winery="${esc(x.id)}" novalidate><strong>${esc(x.name)}</strong><small class="muted"> · ${esc(x.slug)}</small>
      <div class="two">${field(`o-${x.id}`, 'Pozvať ownera (e-mail)', '', { type: 'email' })}<button class="btn btn--ghost" type="submit">Pozvánka</button></div></form>`).join('')}
    <h2>Nové vinárstvo</h2>
    <form id="nw" novalidate>
      ${field('name', 'Celý názov', '', { extra: 'required' })}
      <div class="two">${field('short', 'Krátky názov', '', { extra: 'required' })}${field('prefix', 'Predpona objednávok', '', { extra: 'maxlength="4" autocapitalize="characters"' })}</div>
      ${field('slug', 'Adresa (malé písmená, pomlčky)', '', { extra: 'autocapitalize="off" required' })}
      ${field('email', 'E-mail ownera', '', { type: 'email', extra: 'required' })}
      <button class="btn btn--block" type="submit">Založiť a vytvoriť pozvánku</button>
    </form>`;
  document.getElementById('nw').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    try {
      const token = await api.rpc('create_winery', { p_slug: d.slug, p_name: d.name, p_short_name: d.short, p_prefix: d.prefix || 'OBJ', p_owner_email: d.email });
      go(`#/platforma?pozvanka=${encodeURIComponent(M.inviteLink(BASE, token))}&email=${encodeURIComponent(d.email)}`);
    } catch (err) { toast(err.message); }
  };
  for (const form of view.querySelectorAll('form.owinv')) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const wid = e.target.dataset.winery;
      const email = String(formData(e.target)[`o-${wid}`] || '').trim();
      try {
        const token = await api.rpc('create_invitation', { p_kind: 'winery_admin', p_email: email, p_winery: wid, p_org: null, p_role: 'owner' });
        go(`#/platforma?pozvanka=${encodeURIComponent(M.inviteLink(BASE, token))}&email=${encodeURIComponent(email)}`);
      } catch (err) { toast(err.message); }
    };
  }
}

// Router ------------------------------------------------------------------------------------------------------------
function parseHash() {
  const [path, query] = (location.hash.replace(/^#/, '') || '/').split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(query || '') };
}

let routing = 0;
/** Prekreslí obrazovku po akcii bez skoku na začiatok stránky. */
export const refresh = () => route({ keepScroll: true });
// Prepínače v rámci obrazovky (obdobie, segment, filter) označené data-keep menia adresu, ale neskáču hore.
let keepNext = false;
document.addEventListener?.('click', (e) => { if (e.target?.closest?.('a[data-keep]')) keepNext = true; }, true);
export async function route(opts) {
  const ticket = ++routing;
  const keepScroll = Boolean(opts?.keepScroll) || keepNext;
  keepNext = false;
  const y = window.scrollY || 0;
  const { parts, params } = parseHash();
  const [page, a, b] = parts;
  view.onclick = null;
  view.onchange = null;
  document.getElementById('toast')?.classList.remove('is-on');
  if (!S.loaded) {
    try { await loadMe(); } catch (err) { view.innerHTML = errorBox(err); return; }
  }
  if (page === 'demo') { await demoLogin(params); return; }
  if (page === 'prihlasenie') { if (S.user) go('#/'); else login(params); return; }
  if (!S.user) { needLogin(); return; }
  try {
    if (page === 'v' && b === 'kosik') await checkoutScreen(a);
    else if (page === 'v') await shopScreen(a);
    else if (page === 'objednavky') await ordersScreen();
    else if (page === 'o') await orderScreen(a);
    else if (page === 'firmy') firmsScreen(params);
    else if (page === 'ucet') accountScreen();
    else if (page === 'pozvanka') await inviteScreen(a);
    else if (page === 'pridat') joinScreen(a, b);
    else if (page === 'platforma') await platformScreen(params);
    else if (page === 'admin') await renderStaff({ api, S, view, BASE, go, route, refresh, tabs, brand, loadMe, timeline }, parts.slice(1), params);
    else await home();
  } catch (err) {
    if (ticket === routing) view.innerHTML = `${errorBox(err)}<a class="btn btn--ghost btn--block" href="#/">Domov</a>`;
  }
  if (ticket === routing) {
    view.querySelectorAll?.('[data-copy]').forEach((el) => { el.onclick = () => copy(el.dataset.copy); });
    view.querySelectorAll?.('[data-share]').forEach((el) => { el.onclick = () => share(el.dataset.share, el.dataset.text || ''); });
    window.scrollTo?.(0, keepScroll ? y : 0);
  }
}

// Štart: tokeny z odkazu v e-maile (alebo chyba, keď je odkaz neplatný), potom router.
const mailError = /error/.test(location.hash) ? authError(location.hash) : (/error/.test(location.search || '') ? authError(location.search) : null);
if (mailError) {
  loginNotice = mailError;
  if (history.replaceState) history.replaceState(null, '', `${location.pathname || ''}#/prihlasenie`);
  else location.hash = '#/prihlasenie';
}
const fromMail = parseAuthHash(location.hash);
if (fromMail) {
  api.auth.fromHash(location.hash);
  const pending = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  history.replaceState?.(null, '', `${location.pathname || ''}${pending || '#/'}`);
  if (!history.replaceState) location.hash = pending || '#/';
}
window.addEventListener('hashchange', route);
// Objednávky a stavy sa menia u iných ľudí: pri návrate do appky obnoviť obrazovku.
const LIVE = [/^#\/objednavky/, /^#\/o\//, /^#\/admin\/[^/?]+(\?.*)?$/, /^#\/admin\/[^/]+\/obj\//];
window.addEventListener('focus', () => { if (LIVE.some((re) => re.test(location.hash))) refresh(); });
route();
