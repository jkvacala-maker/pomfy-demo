// Winery Staff: objednávky a príprava, sklad, odberatelia, prehľad predaja, vína, tím a nastavenia vinárstva.
import * as M from './model.js';
import * as D from './data.js';
import { esc, field, select, formData, toast, STATUS_CLASS, ICON, TYPE, copyBox, mailto } from './ui.js';
import { formatPrice } from '../shop.js';
import { formatDay, isoDate } from '../delivery.js';
import { isOpen, nextAction, notificationFor, statusLabel, sumDays } from '../orders.js';
import * as RT from './route.js';

const ROAD = ['delivery', 'courier'];
const onRoad = (o) => ROAD.includes(o.fulfilment.type) && ['ready', 'shipped'].includes(o.status);
const FILTERS = [
  ['otvorene', 'Otvorené', (o) => isOpen(o)],
  ['rozvoz', '🚚 Na rozvoz', onRoad],
  ['new', 'Nové', (o) => o.status === 'new'],
  ['preparing', 'Pripravuje sa', (o) => o.status === 'preparing'],
  ['ready', 'Pripravené', (o) => o.status === 'ready'],
  ['shipped', 'Na ceste', (o) => o.status === 'shipped'],
  ['done', 'Hotové', (o) => o.status === 'done'],
  ['cancelled', 'Zrušené', (o) => o.status === 'cancelled'],
];
const CATEGORY = [['biele', 'Biele'], ['cervene', 'Červené'], ['ruzove', 'Ružové'], ['sumive', 'Šumivé']];
const label = (o) => (o.status === 'cancelled' ? 'Zrušená' : statusLabel(o));
const custName = (o) => o.customer.companyName || o.customer.name || o.customer.email || 'Zákazník';
const euros = (cents) => (Number(cents || 0) / 100).toFixed(2).replace('.', ',');
const cents = (v) => Math.round(Number(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, '')) * 100);

export async function renderStaff(ctx, parts, params) {
  const [slug, page, id] = parts;
  const access = ctx.S.access.find((a) => a.slug === slug);
  if (!access) {
    ctx.tabs([], '');
    ctx.view.innerHTML = '<div class="empty"><span>🔒</span>K správe tohto vinárstva nemáte prístup.</div><a class="btn btn--ghost btn--block" href="#/">Domov</a>';
    return;
  }
  const w = await D.wineryBySlug(ctx.api, slug);
  const c = { ...ctx, w, slug, owner: access.role === 'owner', base: `#/admin/${slug}` };
  ctx.brand(w);
  const active = { obj: 'obj', sklad: 'sklad', odberatelia: 'odberatelia', prehlad: 'prehlad', nastavenia: 'nastavenia' }[page] || 'obj';
  ctx.tabs([
    ['obj', c.base, '📥', 'Objednávky'], ['sklad', `${c.base}/sklad`, '📦', 'Sklad'], ['odberatelia', `${c.base}/odberatelia`, '👥', 'Odberatelia'],
    ['prehlad', `${c.base}/prehlad`, '📊', 'Prehľad'], ['nastavenia', `${c.base}/nastavenia`, '⚙️', 'Nastavenia'],
  ], active);
  if (page === 'obj' && id) return orderDetail(c, id);
  if (page === 'rozvoz') return deliveryRoute(c);
  if (page === 'sklad') return stock(c);
  if (page === 'odberatelia') return customers(c, params);
  if (page === 'prehlad') return overview(c);
  if (page === 'nastavenia') return settings(c, params);
  return inbox(c, params);
}

const hero = (c, title) => `<div class="eyebrow">Winery Staff · ${esc(c.w.short_name)}</div><h1>${title}</h1>`;

// Objednávky ------------------------------------------------------------------------------------------
async function inbox(c, params) {
  const rows = await D.wineryOrders(c.api, c.w.id);
  const all = rows.map(M.orderView);
  const f = params.get('filter') === 'aktivne' ? 'otvorene' : params.get('filter') || 'otvorene';
  const [, , test] = FILTERS.find((x) => x[0] === f) || FILTERS[0];
  const sortKey = (o) => `${o.fulfilment.date || '9999'}-${o.createdAt}`;
  const list = all.filter(test).sort((a, b) => (['otvorene', 'rozvoz'].includes(f) ? sortKey(a).localeCompare(sortKey(b)) : 0));
  const count = (t) => all.filter(t).length;
  const today = isoDate(new Date());
  c.view.innerHTML = `
    <section class="ahero">${hero(c, 'Objednávky')}
      <div class="astats">
        <div><strong>${count((o) => o.status === 'new')}</strong><small>nové</small></div>
        <div><strong>${count((o) => o.status === 'preparing')}</strong><small>pripravuje sa</small></div>
        <div><strong>${count((o) => o.status === 'ready')}</strong><small>pripravené</small></div>
        <div><strong>${count((o) => isOpen(o) && o.fulfilment.date === today)}</strong><small>na dnes</small></div>
      </div></section>
    <div class="chips">${FILTERS.map(([k, l, t]) => `<a class="chip ${k === f ? 'is-on' : ''}" href="${c.base}?filter=${k}">${l} ${count(t) ? `<b>${count(t)}</b>` : ''}</a>`).join('')}</div>
    ${f === 'rozvoz' ? `<a class="btn btn--block route-cta" href="${c.base}/rozvoz">🗺️ Naplánovať rozvoz${count(onRoad) ? ` · ${count(onRoad)} obj.` : ''}</a>` : ''}
    ${list.length ? list.map((o) => {
      const picked = o.lines.filter((l) => o.picked[l.id]).length;
      return `<a class="aorder" href="${c.base}/obj/${esc(o.id)}">
        <div class="aorder__top"><strong>${esc(custName(o))}</strong><span class="status ${STATUS_CLASS[o.status]}">${esc(label(o))}</span></div>
        <div class="aorder__when cap">${ICON[o.fulfilment.type]} ${TYPE[o.fulfilment.type]} · ${o.fulfilment.date ? (o.fulfilment.date === today ? 'dnes' : formatDay(o.fulfilment.date)) : 'čo najskôr'}${o.fulfilment.window ? `, ${esc(o.fulfilment.window)}` : ''}</div>
        <div class="aorder__meta"><span>${esc(o.number)} · ${o.totals.bottles} fl. · ${formatPrice(o.totals.gross)}</span>
          ${['new', 'preparing'].includes(o.status) ? `<span class="aprog"><i style="width:${Math.round((picked / Math.max(1, o.lines.length)) * 100)}%"></i></span><small>${picked}/${o.lines.length}</small>` : ''}</div></a>`;
    }).join('') : '<div class="empty"><span>📭</span>V tomto stave nie je žiadna objednávka.</div>'}`;
}

async function orderDetail(c, id) {
  const [row, events] = await Promise.all([D.wineryOrder(c.api, c.w.id, id), D.orderEvents(c.api, id)]);
  if (!row) { c.view.innerHTML = '<div class="empty"><span>🔍</span>Objednávka sa nenašla.</div>'; return; }
  const o = M.orderView(row);
  const f = o.fulfilment;
  const picking = ['new', 'preparing'].includes(o.status);
  const next = o.status === 'cancelled' ? null : nextAction(o);
  const msg = next ? notificationFor({ ...o, status: next.status }, M.toSettings(c.w), new Date()) : null;
  c.view.innerHTML = `
    <a class="back" href="${c.base}">← Objednávky</a>
    <div class="adetail__head"><div><div class="eyebrow">${esc(o.number)}</div><h1>${esc(custName(o))}</h1></div>
      <span class="status ${STATUS_CLASS[o.status]}">${esc(label(o))}</span></div>
    <div class="box afulfil"><span class="afulfil__icon">${ICON[f.type]}</span><div><strong>${TYPE[f.type]}</strong>
      <p>${f.date ? `${formatDay(f.date)}${f.window ? `, ${esc(f.window)}` : ''}` : 'čo najskôr'}${f.address ? `<br>${esc(f.address)}, ${esc(f.city)}` : ''}</p>
      <p class="muted">${[o.customer.email, o.customer.phone || f.phone, o.customer.ico ? `IČO ${o.customer.ico}` : ''].filter(Boolean).map(esc).join(' · ')}</p>
      ${f.note ? `<p>📝 ${esc(f.note)}</p>` : ''}</div></div>
    ${o.cancelReason ? `<div class="notice notice--static">Zrušená: ${esc(o.cancelReason)}</div>` : ''}
    <h2>${picking ? 'Pripraviť' : 'Položky'}</h2>
    <div class="checklist">${o.lines.map((l) => `<button type="button" class="check ${o.picked[l.id] ? 'is-on' : ''}" ${picking ? `data-pick="${esc(l.id)}"` : 'disabled'}>
      <span class="check__box">${o.picked[l.id] ? '✓' : ''}</span><span class="check__name">${esc(l.name)}</span><span class="check__qty">${l.qty} fl.</span></button>`).join('')}</div>
    <div class="sum">${o.totals.discount ? `<div class="sum__disc"><span>Zľava odberateľa ${M.pct(o.totals.discountRate)}</span><span>−${formatPrice(o.totals.discount)}</span></div>` : ''}
      <div class="total"><span>${o.totals.bottles} fl.</span><span>${formatPrice(o.totals.gross)} s DPH</span></div></div>
    ${next ? `<button class="btn btn--block" data-next ${next.enabled ? '' : 'disabled'}>${esc(next.label)}</button>
      ${msg ? `<p class="demo-note">Zákazník v appke uvidí: <strong>${esc(msg.title)}</strong> ${esc(msg.body)}</p>` : ''}` : ''}
    ${['new', 'preparing', 'ready'].includes(o.status) ? `<form id="cancel" class="box" novalidate><strong>Zrušiť objednávku</strong>
      ${field('reason', 'Dôvod (uvidí zákazník)', '')}<button class="btn btn--ghost btn--block" type="submit">Zrušiť a vrátiť fľaše na sklad</button></form>` : ''}
    <h2>História</h2>${c.timeline(events)}`;
  c.view.onclick = async (e) => {
    const p = e.target.closest('[data-pick]');
    const n = e.target.closest('[data-next]');
    try {
      if (p) { await c.api.rpc('toggle_picked', { p_order: o.id, p_line: p.dataset.pick }); c.route(); }
      if (n) { const r = await c.api.rpc('advance_order', { p_order: o.id }); toast(label(M.orderView(r))); c.route(); }
    } catch (err) { toast(err.message); }
  };
  const cancel = document.getElementById('cancel');
  if (cancel) cancel.onsubmit = async (e) => {
    e.preventDefault();
    const reason = String(formData(e.target).reason || '').trim();
    if (!reason) { toast('Napíšte dôvod pre zákazníka'); return; }
    try { await c.api.rpc('cancel_order', { p_order: o.id, p_reason: reason }); toast('Objednávka zrušená'); c.route(); } catch (err) { toast(err.message); }
  };
}

// Rozvoz ------------------------------------------------------------------------------------------------
const GEO_KEY = 'vp.geo';
const plans = {};
const geoCache = () => { try { return new Map(Object.entries(JSON.parse(localStorage.getItem(GEO_KEY)) || {})); } catch { return new Map(); } };
const saveGeo = (m) => { try { localStorage.setItem(GEO_KEY, JSON.stringify(Object.fromEntries(m))); } catch { /* bez úložiska */ } };
const place = (address, city) => [address, city].filter(Boolean).join(', ');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function deliveryRoute(c) {
  const rows = await D.wineryOrders(c.api, c.w.id);
  const all = rows.map(M.orderView).filter(onRoad).sort((a, b) => `${a.fulfilment.date || ''}${a.number}`.localeCompare(`${b.fulfilment.date || ''}${b.number}`));
  const ready = all.filter((o) => o.status === 'ready');
  const going = all.filter((o) => o.status === 'shipped');
  const plan = plans[c.slug] || (plans[c.slug] = { sel: new Set(all.map((o) => o.id)), loop: true, start: place(c.w.address, c.w.city), result: null });
  for (const id of [...plan.sel]) if (!all.find((o) => o.id === id)) plan.sel.delete(id);
  const today = isoDate(new Date());
  const row = (o) => `<label class="rrow">
      <input type="checkbox" data-sel="${esc(o.id)}" ${plan.sel.has(o.id) ? 'checked' : ''}>
      <span><strong>${esc(custName(o))}</strong><small>${esc(place(o.fulfilment.address, o.fulfilment.city) || 'bez adresy')}</small>
        <small>${esc(o.number)} · ${o.totals.bottles} fl. · ${ICON[o.fulfilment.type]} ${o.fulfilment.date ? (o.fulfilment.date === today ? 'dnes' : formatDay(o.fulfilment.date)) : 'čo najskôr'}${o.fulfilment.window ? `, ${esc(o.fulfilment.window)}` : ''}</small></span>
      <span class="status ${STATUS_CLASS[o.status]}">${esc(label(o))}</span></label>`;
  const r = plan.result;
  c.view.innerHTML = `
    <a class="back" href="${c.base}?filter=rozvoz">← Objednávky na rozvoz</a>
    ${hero(c, 'Rozvoz')}
    ${all.length ? '' : '<div class="empty"><span>🚚</span>Žiadna objednávka nie je pripravená na rozvoz. Keď objednávku s rozvozom označíte „Pripravená“, objaví sa tu.</div>'}
    ${ready.length ? `<h2>Pripravené na naloženie <small class="muted">${ready.length}</small></h2>${ready.map(row).join('')}` : ''}
    ${going.length ? `<h2>Na ceste <small class="muted">${going.length}</small></h2>${going.map(row).join('')}` : ''}
    ${all.length ? `<div class="box rplan">
      ${field('start', 'Štart (odkiaľ vyrážate)', plan.start)}
      <label class="rcheck"><input type="checkbox" data-loop ${plan.loop ? 'checked' : ''}> Na konci návrat na štart</label>
      <button class="btn btn--block" type="button" data-plan ${plan.sel.size ? '' : 'disabled'}>🧭 Vypočítať najlepšiu trasu · ${RT.stopsFromOrders(all.filter((o) => plan.sel.has(o.id))).length} zastávok</button>
    </div>` : ''}
    <div id="rresult">${r ? routeResult(c, r, plan) : ''}</div>`;

  c.view.onchange = (e) => {
    const s = e.target.closest('[data-sel]');
    if (s) { if (s.checked) plan.sel.add(s.dataset.sel); else plan.sel.delete(s.dataset.sel); plan.result = null; c.route(); return; }
    if (e.target.closest('[data-loop]')) { plan.loop = e.target.checked; plan.result = null; c.route(); return; }
    if (e.target.name === 'start') { plan.start = String(e.target.value || '').trim(); plan.result = null; }
  };
  c.view.onclick = async (e) => {
    if (e.target.closest('[data-plan]')) {
      plan.start = String(c.view.querySelector('[name="start"]')?.value || plan.start).trim();
      const chosen = all.filter((o) => plan.sel.has(o.id));
      const box = document.getElementById('rresult');
      try {
        plan.result = await computeRoute(plan, chosen, (msg) => { if (box) box.innerHTML = `<div class="hint hint--gold">${esc(msg)}</div>`; });
        c.route();
      } catch (err) { toast(err.message); if (box) box.innerHTML = ''; }
      return;
    }
    const go = e.target.closest('[data-depart]');
    if (go) {
      go.disabled = true;
      try {
        const ids = ready.filter((o) => plan.sel.has(o.id)).map((o) => o.id);
        for (const id of ids) await c.api.rpc('advance_order', { p_order: id });
        if (plan.result) plan.result.stops = plan.result.stops.map((x) => (x.ids.some((id) => ids.includes(id)) ? { ...x, shipped: true } : x));
        toast(`${ids.length} ${ids.length === 1 ? 'objednávka je' : 'objednávky sú'} na ceste`);
        c.route();
      } catch (err) { toast(err.message); go.disabled = false; }
      return;
    }
    const mv = e.target.closest('[data-move]');
    if (mv && plan.result) {
      const r = plan.result;
      const i = Number(mv.dataset.move);
      const j = i + Number(mv.dataset.dir);
      if (j < 0 || j >= r.stops.length) return;
      if (!r.manual) { r.bestKm = r.km; r.best = [...r.stops]; }
      [r.stops[i], r.stops[j]] = [r.stops[j], r.stops[i]];
      r.manual = true;
      remeasure(r);
      const box = document.getElementById('rresult');
      if (box) box.innerHTML = routeResult(c, r, plan);
      box?.querySelector(`[data-move="${j}"][data-dir="${mv.dataset.dir}"]`)?.focus();
      return;
    }
    if (e.target.closest('[data-best]') && plan.result?.best) {
      const r = plan.result;
      const done = new Set(r.stops.filter((x) => x.delivered).map((x) => x.ids.join(',')));
      r.stops = r.best.map((x) => (done.has(x.ids.join(',')) ? { ...x, delivered: true } : x));
      r.manual = false;
      remeasure(r);
      const box = document.getElementById('rresult');
      if (box) box.innerHTML = routeResult(c, r, plan);
      return;
    }
    const done = e.target.closest('[data-delivered]');
    if (done) {
      done.disabled = true;
      try {
        for (const id of done.dataset.delivered.split(',')) await c.api.rpc('advance_order', { p_order: id });
        toast('Doručené');
        if (plan.result) plan.result.stops = plan.result.stops.map((s) => (s.ids.join(',') === done.dataset.delivered ? { ...s, delivered: true } : s));
        c.route();
      } catch (err) { toast(err.message); done.disabled = false; }
    }
  };
}

/** Geokóduje štart a zastávky (OpenStreetMap, max. 1 dopyt za sekundu) a zoradí zastávky do najkratšej trasy. */
async function computeRoute(plan, orders, progress) {
  const cache = geoCache();
  const stops = RT.stopsFromOrders(orders);
  const places = [{ text: plan.start, city: plan.start.split(',').pop().trim() }, ...stops.map((s) => ({ text: place(s.address, s.city), city: s.city }))];
  const coords = [];
  let fresh = 0;
  for (const [i, p] of places.entries()) {
    progress(`Hľadám adresy na mape… ${i + 1}/${places.length}`);
    const cached = cache.has(p.text.toLowerCase());
    if (!cached && fresh++) await wait(1100);
    coords.push(await RT.geocode(p.text, { cache, city: p.city }));
  }
  saveGeo(cache);
  const [startPt, ...stopPts] = coords;
  if (!startPt) throw new Error('Štart sa na mape nenašiel. Upravte adresu štartu.');
  const found = stops.map((s, i) => ({ s, pt: stopPts[i] })).filter((x) => x.pt);
  const missing = stops.map((s, i) => ({ s, pt: stopPts[i] })).filter((x) => !x.pt);
  const order = RT.optimizeOrder(startPt, found.map((x) => x.pt), plan.loop);
  const seq = [...order.map((i) => found[i]), ...missing];
  let prev = startPt;
  const out = seq.map(({ s, pt }) => {
    const km = pt ? RT.haversine(prev, pt) : null;
    if (pt) prev = pt;
    const names = s.orders.map(custName);
    return { place: place(s.address, s.city), names, ids: s.orders.map((o) => o.id), numbers: s.orders.map((o) => o.number),
      bottles: s.orders.reduce((n, o) => n + o.totals.bottles, 0), phone: s.orders.map((o) => o.customer.phone || o.fulfilment.phone).find(Boolean) || '',
      shipped: s.orders.every((o) => o.status === 'shipped'), km, approx: Boolean(pt?.approx), missing: !pt, pt: pt || null };
  });
  return remeasure({ start: plan.start, startPt, loop: plan.loop, stops: out, manual: false });
}

/** Prepočíta km medzi zastávkami v aktuálnom poradí (po ručnom presune). */
function remeasure(r) {
  let prev = r.startPt;
  r.stops = r.stops.map((x) => {
    const km = x.pt ? RT.haversine(prev, x.pt) : null;
    if (x.pt) prev = x.pt;
    return { ...x, km };
  });
  r.back = r.loop && r.stops.some((x) => x.pt) ? RT.haversine(prev, r.startPt) : 0;
  r.km = r.stops.reduce((n, x) => n + (x.km || 0), 0) + r.back;
  return r;
}

function routeResult(c, r, plan) {
  const places = r.stops.map((s) => s.place);
  const end = r.loop ? r.start : null;
  const g = RT.googleLinks(r.start, places, end);
  const readyCount = r.stops.filter((s) => !s.shipped && !s.delivered).reduce((n, s) => n + s.ids.length, 0);
  const road = Math.round(r.km * 1.3);
  return `<h2>Trasa · ${r.stops.length} ${r.stops.length === 1 ? 'zastávka' : r.stops.length < 5 ? 'zastávky' : 'zastávok'}</h2>
    <p class="muted">Cca ${road} km po cestách (vzdušne ${Math.round(r.km)} km)${r.loop ? ', s návratom na štart' : ''}. Presnú trasu a čas dopočíta navigácia.</p>
    ${r.manual ? `<div class="hint hint--gold rmanual"><span>Poradie ste upravili ručne${r.bestKm ? ` (+${Math.max(0, Math.round((r.km - r.bestKm) * 1.3))} km oproti najkratšej)` : ''}.</span><button class="link" type="button" data-best>Vrátiť najkratšie poradie</button></div>` : '<p class="muted">Poradie môžete zmeniť šípkami ↑ ↓, napríklad keď niekto potrebuje víno skôr.</p>'}
    <ol class="rstops">
      <li class="rstop rstop--home"><span class="rstop__n">🏠</span><span><strong>Štart</strong><small>${esc(r.start)}</small></span></li>
      ${r.stops.map((s, i) => `<li class="rstop ${s.delivered ? 'is-done' : ''}"><span class="rstop__n">${s.delivered ? '✓' : i + 1}</span>
        <span class="rstop__body"><strong>${esc(s.names.join(', '))}</strong><small>${esc(s.place)}</small>
          <small>${s.numbers.map(esc).join(', ')} · ${s.bottles} fl.${s.km != null ? ` · +${(s.km * 1.3).toFixed(1).replace('.', ',')} km` : ''}</small>
          ${s.missing ? '<small class="rwarn">Adresa sa na mape nenašla, zastávka je zaradená na koniec.</small>' : s.approx ? '<small class="rwarn">Presná adresa sa nenašla, poloha podľa obce.</small>' : ''}
          <span class="rstop__acts">
            <a href="${RT.googleStop(s.place)}" target="_blank" rel="noopener">Google</a>
            <a href="${RT.appleStop(s.place)}" target="_blank" rel="noopener">Apple</a>
            ${s.phone ? `<a href="tel:${esc(s.phone.replace(/\s+/g, ''))}">📞 Volať</a>` : ''}
            ${s.shipped && !s.delivered ? `<button class="btn btn--sm" type="button" data-delivered="${esc(s.ids.join(','))}">Doručené</button>` : ''}
          </span></span>
        <span class="rstop__move">
          <button type="button" data-move="${i}" data-dir="-1" aria-label="Posunúť vyššie" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" data-move="${i}" data-dir="1" aria-label="Posunúť nižšie" ${i === r.stops.length - 1 ? 'disabled' : ''}>↓</button>
        </span></li>`).join('')}
      ${r.loop ? `<li class="rstop rstop--home"><span class="rstop__n">🏠</span><span><strong>Návrat</strong><small>+${(r.back * 1.3).toFixed(1).replace('.', ',')} km</small></span></li>` : ''}
    </ol>
    <div class="rexport">
      ${g.map((u, i) => `<a class="btn btn--block" href="${u}" target="_blank" rel="noopener">🗺️ Google Mapy${g.length > 1 ? ` · úsek ${i + 1}/${g.length}` : ''}</a>`).join('')}
      <a class="btn btn--ghost btn--block" href="${RT.appleLink(r.start, places, end)}" target="_blank" rel="noopener">🍎 Apple Mapy</a>
    </div>
    ${readyCount ? `<button class="btn btn--block route-go" type="button" data-depart>🚚 Vyraziť · ${readyCount} ${readyCount === 1 ? 'objednávka' : readyCount < 5 ? 'objednávky' : 'objednávok'} na cestu</button>
      <p class="demo-note">Zákazníci uvidia „Na ceste“. Pri každej zastávke potom kliknite „Doručené“.</p>` : ''}`;
}

// Sklad -------------------------------------------------------------------------------------------------
const LEVEL = { ok: ['', 'na sklade'], low: ['stock--low', 'dochádza'], out: ['stock--out', 'vypredané'], untracked: ['stock--none', 'nesleduje sa'] };

async function stock(c) {
  const { rows, moves } = await D.stockData(c.api, c.w.id);
  const low = rows.filter((r) => M.stockLevel(r) === 'low').length;
  const out = rows.filter((r) => M.stockLevel(r) === 'out').length;
  const tracked = rows.filter((r) => r.stock !== null);
  c.view.innerHTML = `
    <section class="ahero">${hero(c, 'Sklad')}
      <div class="astats astats--3">
        <div><strong>${tracked.reduce((s, r) => s + r.stock, 0)}</strong><small>fliaš spolu</small></div>
        <div><strong>${low}</strong><small>dochádza</small></div>
        <div><strong>${out}</strong><small>vypredané</small></div>
      </div></section>
    <p class="muted">Príjem pripočíta fľaše, inventúra nastaví presný stav, korekcia pripočíta alebo odpočíta (napr. −2 rozbité). Objednávky odpočítavajú automaticky, zrušenie vráti.</p>
    ${rows.map((r) => {
      const lv = M.stockLevel(r);
      return `<article class="box srow">
        <div class="srow__top"><strong>${esc(r.name)}</strong><span class="stock ${LEVEL[lv][0]}">${r.stock === null ? LEVEL[lv][1] : `${r.stock} fl. · ${LEVEL[lv][1]}`}</span></div>
        <form class="sform" data-wine="${esc(r.id)}" novalidate>
          <select name="kind" aria-label="Druh">${r.stock === null ? '<option value="count">Začať sledovať (inventúra)</option>' : '<option value="receipt">Príjem</option><option value="count">Inventúra</option><option value="adjust">Korekcia ±</option>'}</select>
          <input name="qty" inputmode="numeric" placeholder="fliaš" aria-label="Počet fliaš">
          <input name="note" placeholder="poznámka" aria-label="Poznámka">
          <button class="btn" type="submit">Zapísať</button>
        </form>
        <div class="srow__meta"><small>hranica upozornenia ${r.low_stock} fl.${r.last_move ? ` · posledný pohyb ${new Date(r.last_move).toLocaleDateString('sk-SK')}` : ''}</small>
          ${r.stock !== null ? `<button type="button" class="link" data-untrack="${esc(r.id)}">Nesledovať</button>` : `<button type="button" class="link" data-avail="${esc(r.id)}" data-on="${r.available ? '0' : '1'}">${r.available ? 'Označiť ako vypredané' : 'Označiť ako na sklade'}</button>`}</div>
      </article>`;
    }).join('') || '<div class="empty"><span>🍾</span>Najprv pridajte vína v Nastaveniach.</div>'}
    <h2>Posledné pohyby</h2>
    ${moves.length ? `<div class="days14">${moves.map((m) => `<div class="drow"><span>${esc(m.wines?.name || '')}<br><small>${M.STOCK_KIND[m.kind]}${m.note ? ` · ${esc(m.note)}` : ''}</small></span><span>${m.delta > 0 ? '+' : ''}${m.delta}</span><span>${m.stock_after}</span><span><small>${new Date(m.at).toLocaleDateString('sk-SK')}</small></span></div>`).join('')}</div>` : '<p class="muted">Zatiaľ žiadne pohyby.</p>'}`;
  for (const form of c.view.querySelectorAll('form.sform')) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const qty = Number.parseInt(String(d.qty || '').replace(/\s+/g, ''), 10);
      if (!Number.isFinite(qty)) { toast('Zadajte počet fliaš'); return; }
      try {
        const now = await c.api.rpc('record_stock', { p_wine: e.target.dataset.wine, p_kind: d.kind, p_qty: qty, p_note: d.note || '' });
        toast(`Nový stav: ${now} fl.`);
        c.route();
      } catch (err) { toast(err.message); }
    };
  }
  c.view.onclick = async (e) => {
    const u = e.target.closest('[data-untrack]');
    const a = e.target.closest('[data-avail]');
    try {
      if (u) { await c.api.rpc('untrack_stock', { p_wine: u.dataset.untrack }); toast('Sklad sa pri víne nesleduje'); c.route(); }
      if (a) { await c.api.update('wines', { id: `eq.${a.dataset.avail}` }, { in_stock: a.dataset.on === '1' }); c.route(); }
    } catch (err) { toast(err.message); }
  };
}

// Odberatelia ---------------------------------------------------------------------------------------------
async function customers(c, params) {
  const { list, regions } = await D.customersData(c.api, c.w.id);
  const std = Number(c.w.company_discount) || 0;
  const invite = params.get('pozvanka');
  c.view.innerHTML = `
    ${hero(c, 'Odberatelia')}
    <p class="muted">Štandard je ${M.pct(std)} pre firmy a 0 % pre osoby. Zvolená zľava platí na celú objednávku.</p>
    ${invite ? copyBox('Pozvánka pre zákazníka', invite, mailto(params.get('email') || '', `Pozvánka: ${c.w.name}`, `Dobrý deň,\n\npozývame vás nakupovať u nás: ${invite}\n\nOdkaz otvorte a prihláste sa týmto e-mailom.\n\n${c.w.name}`)) : ''}
    ${list.length ? list.map((x) => {
      const company = x.kind === 'company';
      const custom = x.discount_rate !== null;
      return `<article class="cust">
        <div class="cust__top"><div><strong>${esc(x.name)}</strong>
          <small>${company ? `Firma · IČO ${esc(x.ico)}${x.city ? ` · ${esc(x.city)}` : ''}` : `Osoba · ${esc(x.email)}`}</small></div>
          <span class="cust__rate ${x.status === 'pending' ? 'is-pending' : ''}">${M.STATUS_TEXT[x.status]}</span></div>
        <div class="cust__stats"><span><b>${x.orders}</b> obj.</span><span><b>${x.bottles}</b> fl.</span><span><b>${formatPrice(x.gross)}</b></span>${x.last_order ? `<span>naposledy ${new Date(x.last_order).toLocaleDateString('sk-SK')}</span>` : ''}</div>
        <div class="cust__chips">
          ${x.status !== 'approved' ? `<button class="chip" data-link="${x.link_id}" data-status="approved">✓ Schváliť</button>` : ''}
          ${x.status !== 'blocked' ? `<button class="chip" data-link="${x.link_id}" data-status="blocked">Zablokovať</button>` : ''}
        </div>
        <div class="cust__chips">
          <button class="chip ${!custom ? 'is-on' : ''}" data-link="${x.link_id}" data-rate="std">Štandard ${M.pct(company ? std : 0)}</button>
          ${M.DISCOUNTS.filter((r) => r !== (company ? std : 0) || (custom && Number(x.discount_rate) === r)).map((r) => `<button class="chip ${custom && Number(x.discount_rate) === r ? 'is-on' : ''}" data-link="${x.link_id}" data-rate="${r}">${M.pct(r)}</button>`).join('')}
        </div>
        ${company && regions.length ? `<div class="cust__chips"><span class="muted">Rozvoz:</span>${regions.map((r) => `<button class="chip ${x.region_id === r.id ? 'is-on' : ''}" data-link="${x.link_id}" data-region="${r.id}">${esc(r.name)}</button>`).join('')}</div>` : ''}
      </article>`;
    }).join('') : '<div class="empty"><span>👥</span>Zatiaľ žiadni odberatelia. Pozvite ich nižšie alebo im pošlite odkaz z Nastavení.</div>'}
    <form id="inv" class="box" novalidate><strong>Pozvať zákazníka</strong>
      <p class="muted">Pozvaný sa po prihlásení rovno pridá ako schválený odberateľ.</p>
      ${field('email', 'E-mail', '', { type: 'email' })}<button class="btn btn--block" type="submit">Vytvoriť pozvánku</button></form>`;
  c.view.onclick = async (e) => {
    const b = e.target.closest('[data-link]');
    if (!b) return;
    const patch = b.dataset.status ? { status: b.dataset.status } : b.dataset.region ? { region_id: b.dataset.region } : { discount_rate: b.dataset.rate === 'std' ? null : Number(b.dataset.rate) };
    try {
      await c.api.update('customer_links', { id: `eq.${b.dataset.link}` }, patch);
      toast(b.dataset.status === 'approved' ? 'Schválené' : b.dataset.status === 'blocked' ? 'Zablokované' : b.dataset.region ? 'Región uložený' : 'Zľava uložená');
      c.route();
    } catch (err) { toast(err.message); }
  };
  document.getElementById('inv').onsubmit = async (e) => {
    e.preventDefault();
    const email = String(formData(e.target).email || '').trim();
    try {
      const token = await c.api.rpc('create_invitation', { p_kind: 'customer', p_email: email, p_winery: c.w.id, p_org: null, p_role: '' });
      c.go(`${c.base}/odberatelia?pozvanka=${encodeURIComponent(M.inviteLink(c.BASE, token))}&email=${encodeURIComponent(email)}`);
    } catch (err) { toast(err.message); }
  };
}

// Prehľad predaja -----------------------------------------------------------------------------------------
async function overview(c) {
  const month = M.salesRows(await D.sales(c.api, c.w.id, 30));
  const rows = month.slice(0, 14);
  const [today, yesterday] = month;
  const week = sumDays(month.slice(0, 7));
  const all = sumDays(month);
  const max = Math.max(1, ...rows.map((r) => r.gross));
  const avg = (p) => (p.orders ? formatPrice(Math.round(p.gross / p.orders)) : '–');
  const trend = today?.gross && yesterday?.gross ? Math.round(((today.gross - yesterday.gross) / yesterday.gross) * 100) : null;
  const kpi = (t, p) => `<div class="kpi"><small>${t}</small><strong>${formatPrice(p.gross)}</strong><span>${p.orders} obj. · ${p.bottles} fl. · Ø ${avg(p)}</span></div>`;
  c.view.innerHTML = `
    <section class="ahero">${hero(c, 'Prehľad')}
      <div class="astats astats--3">
        <div><strong>${today?.orders ?? 0}</strong><small>objednávok dnes</small></div>
        <div><strong>${today?.bottles ?? 0}</strong><small>fliaš dnes</small></div>
        <div><strong>${euros(today?.gross)}</strong><small>€ dnes${trend === null ? '' : ` · ${trend >= 0 ? '+' : ''}${trend} % vs. včera`}</small></div>
      </div></section>
    <div class="kpis">${kpi('Posledných 7 dní', week)}${kpi('Posledných 30 dní', all)}</div>
    <h2>Po dňoch</h2>
    <div class="days14"><div class="drow drow--head"><span>Deň</span><span>Obj.</span><span>Fľaše</span><span>Suma</span></div>
      ${rows.map((r, i) => `<div class="drow ${r.orders ? '' : 'is-zero'}"><span class="cap">${i === 0 ? 'Dnes' : i === 1 ? 'Včera' : formatDay(r.date)}</span><span>${r.orders}</span><span>${r.bottles}</span>
        <span><b>${r.orders ? formatPrice(r.gross) : '–'}</b><i class="dbar" style="width:${Math.round((r.gross / max) * 100)}%"></i></span></div>`).join('')}</div>
    <p class="demo-note">Podľa dňa objednania, s DPH, po zľavách, vrátane dopravy. Zrušené objednávky sa nerátajú.</p>`;
}

// Nastavenia: vinárstvo, vína, tím ---------------------------------------------------------------------------
const DAY_NAMES = ['Nedeľa', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota'];

const DAY_SHORT = ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'];
function regionForm(r) {
  const days = new Set(r?.days || []);
  return `<form class="box rform" ${r ? `data-region="${esc(r.id)}"` : ''} novalidate>
    ${r ? '' : '<strong>Pridať región</strong>'}
    ${field('name', 'Názov regiónu', r?.name || '', { extra: 'placeholder="napr. Bratislava a okolie"' })}
    <div class="field"><span class="field__label">Dni rozvozu</span><div class="daypick">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label><input type="checkbox" name="d-${d}" ${days.has(d) ? 'checked' : ''}><span>${DAY_SHORT[d]}</span></label>`).join('')}</div></div>
    ${field('windows', 'Časové okná (oddeľte čiarkou)', (r?.windows || []).join(', '), { extra: 'placeholder="8:00 – 11:00, 13:00 – 16:00"' })}
    <div class="wform__row">${r ? `<button class="link" type="button" data-delregion="${esc(r.id)}">Odstrániť</button>` : '<span></span>'}<button class="btn btn--ghost" type="submit">${r ? 'Uložiť' : 'Pridať región'}</button></div>
  </form>`;
}

async function settings(c, params) {
  const { wines, team, code, pickup, regions } = await D.settingsData(c.api, c.w.id);
  const w = c.w;
  const invite = params.get('pozvanka');
  const shopLink = `${c.BASE}#/v/${w.slug}`;
  c.view.innerHTML = `
    ${hero(c, 'Nastavenia')}
    ${invite ? copyBox('Pozvánka do tímu', invite, mailto(params.get('email') || '', `Pozvánka do tímu ${w.name}`, `Ahoj,\n\npozývam ťa do správy vinárstva ${w.name}: ${invite}\n\nOdkaz otvor a prihlás sa týmto e-mailom.`)) : ''}
    <h2>Odkazy pre zákazníkov</h2>
    ${copyBox('Obchod vinárstva', shopLink, '')}
    ${w.visibility === 'code' && code ? copyBox(`Pridanie s kódom ${code}`, M.joinLink(c.BASE, w.slug, code), '') : ''}

    <h2>Vinárstvo</h2>
    <form id="ws" novalidate>
      ${field('name', 'Celý názov', w.name)}${field('short_name', 'Krátky názov', w.short_name)}
      ${field('about', 'Krátky popis', w.about)}
      <div class="two">${field('address', 'Adresa odberu', w.address)}${field('city', 'PSČ a obec', w.city)}</div>
      <div class="two">${field('phone', 'Telefón', w.phone, { type: 'tel' })}${field('email', 'E-mail', w.email, { type: 'email' })}</div>
      ${field('logo_path', 'Logo (odkaz na obrázok)', w.logo_path)}
      <div class="two">${field('color_main', 'Hlavná farba', w.color_main, { type: 'color' })}${field('color_accent', 'Doplnková farba', w.color_accent, { type: 'color' })}</div>
      ${select('visibility', 'Kto sa môže pridať', [['public', 'Ktokoľvek (verejné)'], ['code', 'S kódom vinárstva'], ['invite', 'Len na pozvánku']], w.visibility)}
      ${field('join_code', 'Kód vinárstva', code || '', { extra: 'autocapitalize="characters"' })}
      ${select('company_discount', 'Štandardná zľava pre firmy', M.DISCOUNTS.map((r) => [r, M.pct(r)]), Number(w.company_discount))}
      <div class="two">${field('shipping', 'Kuriér (€)', euros(w.shipping), { extra: 'inputmode="decimal"' })}${field('free_from', 'Doprava zadarmo od (€)', euros(w.free_from), { extra: 'inputmode="decimal"' })}</div>
      <div class="two">${field('cutoff_hour', 'Uzávierka rozvozu (hodina deň vopred)', w.cutoff_hour, { type: 'number', extra: 'min="0" max="23"' })}${field('order_prefix', 'Predpona objednávok', w.order_prefix, { extra: 'maxlength="4" autocapitalize="characters"' })}</div>
      <button class="btn btn--block" type="submit">Uložiť vinárstvo</button>
    </form>

    <h2>Osobný odber</h2>
    <form id="ph" class="box" novalidate>
      <p class="muted">Dni a hodiny, kedy si zákazníci môžu víno vyzdvihnúť. Zákazník si vyberie deň a hodinu.</p>
      ${[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = pickup.find((x) => x.weekday === d);
        return `<div class="phrow"><label><input type="checkbox" name="on-${d}" ${h ? 'checked' : ''}> ${DAY_NAMES[d]}</label>
          <input type="time" name="o-${d}" value="${esc((h?.opens || '09:00').slice(0, 5))}" aria-label="${DAY_NAMES[d]} od">
          <span>–</span><input type="time" name="c-${d}" value="${esc((h?.closes || '17:00').slice(0, 5))}" aria-label="${DAY_NAMES[d]} do"></div>`;
      }).join('')}
      <button class="btn btn--block" type="submit">Uložiť otváracie hodiny</button>
    </form>

    <h2>Rozvoz po regiónoch</h2>
    <p class="muted">Firmám priradíte región v Odberateľoch. Firma si potom vyberie deň a časové okno rozvozu.</p>
    ${regions.map((r) => regionForm(r)).join('')}
    ${regionForm(null)}

    <h2>Vína</h2>
    ${wines.map((x) => `<form class="box wform" data-wine="${esc(x.id)}" novalidate>
      <div class="two">${field(`n-${x.id}`, 'Názov', x.name)}${field(`p-${x.id}`, 'Cena s DPH (€)', euros(x.price), { extra: 'inputmode="decimal"' })}</div>
      <div class="wform__row"><label><input type="checkbox" name="active" ${x.active ? 'checked' : ''}> v ponuke</label><button class="btn btn--ghost" type="submit">Uložiť</button></div>
    </form>`).join('')}
    <form id="nwine" class="box" novalidate><strong>Pridať víno</strong>
      ${field('name', 'Názov', '')}
      <div class="two">${select('category', 'Druh', CATEGORY, 'biele')}${field('price', 'Cena s DPH (€)', '', { extra: 'inputmode="decimal"' })}</div>
      ${field('summary', 'Krátky popis', '')}${field('image', 'Fotka (odkaz)', '')}
      <button class="btn btn--block" type="submit">Pridať víno</button></form>

    <h2>Tím (Winery Staff)</h2>
    ${team.map((m) => `<div class="box trow"><span><strong>${esc(m.name || m.email)}</strong><br><small>${esc(m.email)} · ${m.role}</small></span>
      ${c.owner && !m.is_me ? `<button class="link" type="button" data-remove="${esc(m.user_id)}">Odobrať</button>` : ''}</div>`).join('')}
    ${c.owner ? `<form id="tinv" class="box" novalidate><strong>Pozvať do tímu</strong>
      ${field('email', 'E-mail', '', { type: 'email' })}${select('role', 'Rola', [['staff', 'Staff (objednávky, sklad, odberatelia)'], ['owner', 'Owner (aj tím a nastavenia)']], 'staff')}
      <button class="btn btn--block" type="submit">Vytvoriť pozvánku</button></form>` : '<p class="muted">Ďalších ľudí do tímu pozýva owner.</p>'}`;

  document.getElementById('ws').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const patch = {
      name: d.name, short_name: d.short_name, about: d.about, address: d.address, city: d.city, phone: d.phone, email: d.email,
      logo_path: d.logo_path, color_main: d.color_main, color_accent: d.color_accent, visibility: d.visibility,
      join_code: String(d.join_code || '').trim().toUpperCase() || null, company_discount: Number(d.company_discount),
      shipping: cents(d.shipping), free_from: cents(d.free_from), cutoff_hour: Number(d.cutoff_hour), order_prefix: String(d.order_prefix || '').toUpperCase(),
    };
    if (patch.visibility === 'code' && !patch.join_code) { toast('Pri pridávaní s kódom zadajte kód'); return; }
    try { await c.api.update('wineries', { id: `eq.${w.id}` }, patch); toast('Uložené'); c.route(); } catch (err) { toast(err.message); }
  };
  document.getElementById('ph').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const open = [0, 1, 2, 3, 4, 5, 6].filter((x) => d[`on-${x}`] === 'on');
    const bad = open.find((x) => !(d[`o-${x}`] && d[`c-${x}`] && d[`c-${x}`] > d[`o-${x}`]));
    if (bad !== undefined) { toast(`${DAY_NAMES[bad]}: koniec musí byť po začiatku`); return; }
    try {
      for (const x of open) await c.api.upsert('pickup_hours', { winery_id: w.id, weekday: x, opens: d[`o-${x}`], closes: d[`c-${x}`] }, 'winery_id,weekday');
      const closed = [0, 1, 2, 3, 4, 5, 6].filter((x) => !open.includes(x));
      if (closed.length) await c.api.remove('pickup_hours', { winery_id: `eq.${w.id}`, weekday: `in.(${closed.join(',')})` });
      toast('Otváracie hodiny uložené');
      c.route();
    } catch (err) { toast(err.message); }
  };
  for (const form of c.view.querySelectorAll('form.rform')) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const rid = e.target.dataset.region;
      const days = [0, 1, 2, 3, 4, 5, 6].filter((x) => d[`d-${x}`] === 'on');
      const windows = String(d.windows || '').split(/[,;\n]/).map((x) => x.trim().replace(/\s*[-–]\s*/, ' – ')).filter(Boolean);
      const name = String(d.name || '').trim();
      if (!name) { toast('Zadajte názov regiónu'); return; }
      if (!days.length) { toast('Vyberte aspoň jeden deň rozvozu'); return; }
      if (!windows.length) { toast('Zadajte aspoň jedno časové okno, napr. 8:00 – 12:00'); return; }
      try {
        if (rid) await c.api.update('delivery_regions', { id: `eq.${rid}` }, { name, days, windows });
        else {
          const code = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34) || 'region';
          await c.api.insert('delivery_regions', { winery_id: w.id, code: `${code}-${Date.now().toString(36).slice(-4)}`, name, days, windows, sort: regions.length });
        }
        toast(rid ? 'Región uložený' : 'Región pridaný');
        c.route();
      } catch (err) { toast(err.message); }
    };
  }
  for (const form of c.view.querySelectorAll('form.wform')) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const idw = e.target.dataset.wine;
      const d = formData(e.target);
      try {
        await c.api.update('wines', { id: `eq.${idw}` }, { name: d[`n-${idw}`], price: cents(d[`p-${idw}`]), active: d.active === 'on' });
        toast('Víno uložené');
      } catch (err) { toast(err.message); }
    };
  }
  document.getElementById('nwine').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const name = String(d.name || '').trim();
    const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
    if (!name || !(cents(d.price) > 0)) { toast('Zadajte názov a cenu'); return; }
    try {
      await c.api.insert('wines', { winery_id: w.id, slug: `${slug}-${Date.now().toString(36).slice(-4)}`, name, category: d.category, price: cents(d.price), summary: d.summary || '', image: d.image || '', sort: wines.length });
      toast('Víno pridané');
      c.route();
    } catch (err) { toast(err.message); }
  };
  const tinv = document.getElementById('tinv');
  if (tinv) tinv.onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    try {
      const token = await c.api.rpc('create_invitation', { p_kind: 'winery_admin', p_email: d.email, p_winery: w.id, p_org: null, p_role: d.role });
      c.go(`${c.base}/nastavenia?pozvanka=${encodeURIComponent(M.inviteLink(c.BASE, token))}&email=${encodeURIComponent(d.email)}`);
    } catch (err) { toast(err.message); }
  };
  c.view.onclick = async (e) => {
    const del = e.target.closest('[data-delregion]');
    if (del) {
      try { await c.api.remove('delivery_regions', { id: `eq.${del.dataset.delregion}` }); toast('Región odstránený'); c.route(); } catch (err) { toast(err.message); }
      return;
    }
    const r = e.target.closest('[data-remove]');
    if (!r) return;
    try { await c.api.remove('winery_members', { winery_id: `eq.${w.id}`, user_id: `eq.${r.dataset.remove}` }); toast('Odobraté z tímu'); c.route(); } catch (err) { toast(err.message); }
  };
}
