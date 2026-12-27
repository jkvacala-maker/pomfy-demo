// Admin vinárstva: objednávky na prípravu, odkliknutie položiek, odoslanie, súhrn na prípravu, zdroj dát.
import { advance, dailySummary, isOpen, nextAction, pickList, statusLabel, sumDays, togglePicked } from './orders.js';
import { formatDay, isoDate } from './delivery.js';
import { demoInbox } from './demo.js';
import { extractSheetId, sheetUrl } from './winery.js';
import { customerKey, DISCOUNT_OPTIONS, discountRate, pricing } from './shop.js';

const FILTERS = [
  ['aktivne', 'Aktívne', (o) => isOpen(o)],
  ['new', 'Nové', (o) => o.status === 'new'],
  ['preparing', 'Pripravuje sa', (o) => o.status === 'preparing'],
  ['ready', 'Pripravené', (o) => o.status === 'ready'],
  ['shipped', 'Na ceste', (o) => o.status === 'shipped'],
  ['done', 'Hotové', (o) => o.status === 'done'],
];
const ICON = { delivery: '🚚', courier: '📦', pickup: '🏠' };
const TYPE = { delivery: 'Rozvoz', courier: 'Kuriér', pickup: 'Osobný odber' };
const STATUS_CLASS = { new: 'st-new', preparing: 'st-prep', ready: 'st-ready', shipped: 'st-ship', done: 'st-done' };

export function renderAdmin(ctx, parts, params) {
  const [page, id] = parts;
  if (page === 'obj') return orderDetail(ctx, id);
  if (page === 'priprava') return prepList(ctx, params);
  if (page === 'data') return dataScreen(ctx);
  if (page === 'odberatelia') return customers(ctx);
  if (page === 'prehlad') return overview(ctx);
  return inbox(ctx, params);
}

const whenText = (o) => {
  const f = o.fulfilment;
  if (!f.date) return 'čo najskôr';
  return f.date === isoDate(new Date()) ? `dnes, ${f.window}` : `${formatDay(f.date)}, ${f.window}`;
};
const custName = (o) => o.customer.companyName || o.customer.name || 'Zákazník';

function update(ctx, order) {
  ctx.state.orders = ctx.state.orders.map((o) => (o.id === order.id ? order : o));
  ctx.save();
}

function inbox(ctx, params) {
  const { view, state, esc, formatPrice, bottlesText } = ctx;
  const f = params.get('filter') || 'aktivne';
  const [, , test] = FILTERS.find((x) => x[0] === f) || FILTERS[0];
  const sortKey = (o) => `${o.fulfilment.date || '9999'}-${o.createdAt}`;
  const list = state.orders.filter(test).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  const count = (t) => state.orders.filter(t).length;
  const today = isoDate(new Date());
  const todayCount = state.orders.filter((o) => isOpen(o) && o.fulfilment.date === today).length;
  view.innerHTML = `
    <section class="ahero">
      <div class="eyebrow">Admin · ${esc(ctx.W.settings.shortName)}</div>
      <h1>Objednávky</h1>
      <div class="astats">
        <div><strong>${count((o) => o.status === 'new')}</strong><small>nové</small></div>
        <div><strong>${count((o) => o.status === 'preparing')}</strong><small>pripravuje sa</small></div>
        <div><strong>${count((o) => o.status === 'ready')}</strong><small>pripravené</small></div>
        <div><strong>${todayCount}</strong><small>na dnes</small></div>
      </div>
    </section>
    <div class="chips">
      ${FILTERS.map(([k, label, t]) => `<a class="chip ${k === f ? 'is-on' : ''}" href="#/admin?filter=${k}">${label} ${count(t) ? `<b>${count(t)}</b>` : ''}</a>`).join('')}
    </div>
    ${list.length ? list.map((o) => {
      const picked = o.lines.filter((l) => o.picked[l.id]).length;
      return `<a class="aorder" href="#/admin/obj/${esc(o.id)}">
        <div class="aorder__top"><strong>${esc(custName(o))}</strong><span class="status ${STATUS_CLASS[o.status]}">${esc(statusLabel(o))}</span></div>
        <div class="aorder__when cap">${ICON[o.fulfilment.type]} ${TYPE[o.fulfilment.type]} · ${esc(whenText(o))}</div>
        <div class="aorder__meta"><span>${esc(o.id)} · ${bottlesText(o.totals.bottles)} · ${formatPrice(o.totals.gross)}</span>
          ${['new', 'preparing'].includes(o.status) ? `<span class="aprog"><i style="width:${Math.round((picked / o.lines.length) * 100)}%"></i></span><small>${picked}/${o.lines.length}</small>` : ''}</div>
      </a>`;
    }).join('') : `<div class="empty"><span>📭</span>${f === 'aktivne' ? 'Žiadne aktívne objednávky.' : 'V tomto stave nie je žiadna objednávka.'}</div>`}
    <button class="btn btn--ghost btn--block" data-demo style="margin-top:12px">+ Pridať ukážkové objednávky</button>
    <p class="demo-note">Ukážka: objednávky zo zákazníckej časti tohto telefónu sa objavia tu. Ukážkové pridajú firmu s rozvozom, odber a kuriéra.</p>`;
  view.onclick = (e) => {
    if (!e.target.closest('[data-demo]')) return;
    const fresh = demoInbox(ctx.W, new Date()).map((o, i) => ({ ...o, id: `${ctx.W.settings.orderPrefix}-${String(Date.now() + i * 7919).slice(-6)}` }));
    state.orders = [...fresh, ...state.orders];
    ctx.save();
    ctx.toast('Pridané 3 ukážkové objednávky');
    inbox(ctx, params);
  };
}

function orderDetail(ctx, id) {
  const { view, state, esc, formatPrice, shortName, bottlesText } = ctx;
  const o = state.orders.find((x) => x.id === id);
  if (!o) { ctx.go('#/admin'); return; }
  const f = o.fulfilment;
  const c = o.customer;
  const act = nextAction(o);
  const picking = ['new', 'preparing'].includes(o.status);
  const picked = o.lines.filter((l) => o.picked[l.id]).length;
  const wineOf = (lid) => ctx.W.wines.find((w) => String(w.id) === String(lid));
  view.innerHTML = `
    <a class="back" href="#/admin">← Objednávky</a>
    <div class="adetail__head">
      <div><div class="eyebrow">${esc(o.id)}</div><h1>${esc(custName(o))}</h1></div>
      <span class="status ${STATUS_CLASS[o.status]}">${esc(statusLabel(o))}</span>
    </div>
    <div class="box afulfil">
      <div class="afulfil__icon">${ICON[f.type]}</div>
      <div>
        <strong class="cap">${TYPE[f.type]} · ${esc(whenText(o))}</strong>
        <p>${f.type === 'pickup' ? 'Vyzdvihne si vo vinárstve' : `${esc(f.address || '')}, ${esc(f.city || '')}`}</p>
        <p>${c.type === 'company' ? `${esc(c.name)} · IČO ${esc(c.ico || '')}<br>` : ''}${c.phone ? `📞 <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a> · ` : ''}${esc(c.email)}</p>
      </div>
    </div>
    <div class="alist__head">
      <h2>${picking ? 'Pripraviť' : 'Položky'}</h2>
      ${picking ? `<span>${picked} z ${o.lines.length} hotovo</span>` : ''}
    </div>
    ${picking ? `<div class="aprog aprog--big"><i style="width:${Math.round((picked / o.lines.length) * 100)}%"></i></div>` : ''}
    <ul class="checklist">
      ${o.lines.map((l) => {
        const w = wineOf(l.id);
        const on = Boolean(o.picked[l.id]) || !picking;
        return `<li><button class="check ${on ? 'is-on' : ''}" data-pick="${esc(l.id)}" ${picking ? '' : 'disabled'}>
          <span class="check__box">${on ? '✓' : ''}</span>
          ${w ? `<img src="${esc(ctx.imgOf(w))}" alt="">` : ''}
          <span class="check__name">${esc(shortName(l.name))}</span>
          <span class="check__qty">${l.qty}×</span>
        </button></li>`;
      }).join('')}
    </ul>
    <div class="sum">${o.totals.discount ? `<div class="sum__disc"><span>Zľava odberateľa ${Math.round(o.totals.discountRate * 100)} %</span><span>−${formatPrice(o.totals.discount)}</span></div>` : ''}<div class="total"><span>${bottlesText(o.totals.bottles)}</span><span>${formatPrice(o.totals.gross)} s DPH</span></div>
      ${c.type === 'company' ? '<div><small>Platba</small><small>faktúra, splatnosť 14 dní</small></div>' : ''}</div>
    ${act ? `<button class="btn btn--block ${act.status === 'shipped' ? 'btn--gold' : ''}" data-next ${act.enabled ? '' : 'disabled'}>${act.status === 'shipped' ? '🚚 ' : act.status === 'ready' ? '✓ ' : ''}${esc(act.label)}</button>
      ${!act.enabled ? '<p class="muted" style="text-align:center">Najprv odklikni všetky položky.</p>' : ''}
      ${act.status === 'shipped' || (act.status === 'ready' && f.type === 'pickup') ? '<p class="muted" style="text-align:center">Zákazník dostane upozornenie.</p>' : ''}` : '<div class="hint">Objednávka je uzavretá ✓</div>'}
    <h3 style="margin-top:22px">História</h3>
    <ol class="timeline timeline--small">
      ${o.history.map((h) => { const d = new Date(h.at); return `<li class="is-done"><strong>${esc(statusLabel({ ...o, status: h.status }))}</strong><small>${d.getDate()}. ${d.getMonth() + 1}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}</small></li>`; }).join('')}
    </ol>
    <a class="btn btn--ghost btn--block" href="#/stav/${esc(o.id)}">Ukážka: pohľad zákazníka →</a>`;
  view.onclick = async (e) => {
    const p = e.target.closest('[data-pick]');
    if (p && !p.disabled) { update(ctx, togglePicked(o, p.dataset.pick, new Date())); orderDetail(ctx, id); return; }
    const n = e.target.closest('[data-next]');
    if (!n || n.disabled) return;
    const next = advance(o, new Date());
    if (next.status === o.status) { ctx.toast('Najprv odklikni všetky položky'); return; }
    update(ctx, next);
    const msg = await ctx.notify(next);
    ctx.toast(msg && next.status !== 'done' ? `Zákazník dostal správu: ${msg.title}` : statusLabel(next));
    orderDetail(ctx, id);
  };
}

function prepList(ctx, params) {
  const { view, state, esc, shortName, bottlesText } = ctx;
  const open = state.orders.filter((o) => ['new', 'preparing'].includes(o.status));
  const dates = [...new Set(open.map((o) => o.fulfilment.date).filter(Boolean))].sort();
  const d = params.get('den') || '';
  const list = pickList(open, d || undefined);
  const total = list.reduce((s, x) => s + x.qty, 0);
  const courier = open.filter((o) => !o.fulfilment.date).length;
  view.innerHTML = `
    <div class="eyebrow">Admin · ${esc(ctx.W.settings.shortName)}</div>
    <h1>Na prípravu</h1>
    <p class="muted">Súčet fliaš zo všetkých objednávok, ktoré ešte nie sú pripravené. Vytiahni zo skladu naraz, potom odklikávaj po objednávkach.</p>
    <div class="chips">
      <a class="chip ${!d ? 'is-on' : ''}" href="#/admin/priprava">Všetko</a>
      ${dates.map((x) => `<a class="chip cap ${d === x ? 'is-on' : ''}" href="#/admin/priprava?den=${x}">${x === isoDate(new Date()) ? 'dnes' : formatDay(x)}</a>`).join('')}
    </div>
    ${list.length ? `
      <div class="prep__total"><strong>${bottlesText(total)}</strong><small>${list.length} druhov${!d && courier ? ` · ${courier}× kuriér` : ''}</small></div>
      <ul class="prep">${list.map((x) => {
        const w = ctx.W.wines.find((v) => String(v.id) === String(x.id));
        return `<li>${w ? `<img src="${esc(ctx.imgOf(w))}" alt="">` : '<span></span>'}<span class="prep__name">${esc(shortName(x.name))}<small>${x.orders}× v objednávkach</small></span><strong>${x.qty}</strong></li>`;
      }).join('')}</ul>` : '<div class="empty"><span>🧺</span>Nič na prípravu.</div>'}
    <h3 style="margin-top:22px">Objednávky</h3>
    ${open.filter((o) => !d || o.fulfilment.date === d).map((o) => `<a class="aorder aorder--mini" href="#/admin/obj/${esc(o.id)}"><span>${ICON[o.fulfilment.type]} ${esc(custName(o))}</span><small>${o.lines.filter((l) => o.picked[l.id]).length}/${o.lines.length}</small></a>`).join('') || '<p class="muted">–</p>'}`;
}

function dataScreen(ctx) {
  const { view, state, W, esc } = ctx;
  const sheetId = state.sheetId || ctx.index.find((x) => x.id === ctx.wineryId)?.sheetId || '';
  const loaded = new Date(W.loadedAt || Date.now());
  view.innerHTML = `
    <div class="eyebrow">Admin · ${esc(W.settings.shortName)}</div>
    <h1>Dáta vinárstva</h1>
    <div class="box">
      <div class="dsrc"><span class="dsrc__dot ${W.source === 'sheet' ? 'is-on' : ''}"></span>
        <div><strong>${W.source === 'sheet' ? 'Google tabuľka' : 'Zabudované dáta'}</strong>
        <small>načítané ${loaded.getHours()}:${String(loaded.getMinutes()).padStart(2, '0')} · ${W.wines.length} vín · ${W.regions.length} regiónov rozvozu · ${W.pickup.length} dní odberu</small></div></div>
      ${W.error ? `<div class="hint hint--err">${esc(W.error)}</div>` : ''}
    </div>
    ${W.errors.length ? `<h3>Na opravu v tabuľke</h3><ul class="derr">${W.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul><p class="muted">Riadky s chybou appka vynechá, ostatné fungujú.</p>` : '<div class="hint">Tabuľka je bez chýb ✓</div>'}
    <h2>Google tabuľka</h2>
    <ol class="steps">
      <li>Stiahni <a href="templates/${esc(ctx.wineryId)}-tabulka.xlsx" download>šablónu tabuľky</a>.</li>
      <li>V Google Drive: <em>Nový → Nahrať súbor</em>, otvor ju a daj <em>Súbor → Uložiť ako tabuľku Google</em>.</li>
      <li><em>Zdieľať → Všeobecný prístup → Ktokoľvek s odkazom → Čitateľ.</em></li>
      <li>Skopíruj odkaz na tabuľku sem a ťukni Načítať.</li>
    </ol>
    <form id="sheet" class="sheetform">
      <div class="field"><label for="f-sheet">Odkaz na Google tabuľku</label>
        <input id="f-sheet" name="sheet" value="${esc(sheetId)}" placeholder="https://docs.google.com/spreadsheets/d/…"></div>
      <button class="btn btn--block" type="submit">Načítať z tabuľky</button>
      ${state.sheetId ? '<button class="btn btn--ghost btn--block" type="button" data-unlink style="margin-top:10px">Odpojiť a použiť zabudované dáta</button>' : ''}
    </form>
    ${sheetId ? `<p class="muted">Kontrola: <a href="${esc(sheetUrl(extractSheetId(sheetId) || sheetId, 'Vina'))}" target="_blank" rel="noopener">hárok Vina ako CSV</a></p>` : ''}
    <h3>Čo tabuľka obsahuje</h3>
    <dl class="profile">
      <dt>Vina</dt><dd>názov, farba, sladkosť, telo, cena, sklad, fotka, popis, k jedlu, príležitosť</dd>
      <dt>Rozvoz</dt><dd>regióny, dni a časové okná</dd>
      <dt>Odber</dt><dd>otváracie hodiny pre osobný odber</dd>
      <dt>Nastavenia</dt><dd>názov, adresa, farby, logo, zľava pre firmy, doprava, uzávierka</dd>
    </dl>
    <h2>Iné vinárstvo</h2>
    <p class="muted">Tá istá appka pre ďalšie vinárstvo: vlastné vína, farby a rozvoz.</p>
    ${ctx.index.map((x) => `<a class="aorder aorder--mini ${x.id === ctx.wineryId ? 'is-current' : ''}" href="?vinarstvo=${esc(x.id)}#/admin/data"><span>${x.id === ctx.wineryId ? '● ' : ''}${esc(x.name)}</span><small>${x.id === ctx.wineryId ? 'aktuálne' : 'prepnúť →'}</small></a>`).join('')}`;
  document.getElementById('sheet').onsubmit = (e) => {
    e.preventDefault();
    const idv = extractSheetId(new FormData(e.target).get('sheet'));
    if (!idv) { ctx.toast('To nevyzerá ako odkaz na Google tabuľku'); return; }
    state.sheetId = idv;
    ctx.save();
    ctx.toast('Načítavam tabuľku…');
    ctx.reload();
  };
  view.onclick = (e) => {
    if (!e.target.closest('[data-unlink]')) return;
    state.sheetId = '';
    ctx.save();
    ctx.reload();
  };
}


/** Odberatelia z objednávok: koľko a za koľko objednali, a individuálna zľava na celú objednávku. */
function customers(ctx) {
  const { view, state, esc, formatPrice } = ctx;
  const map = new Map();
  for (const o of state.orders) {
    const key = customerKey(o.customer);
    const c = map.get(key) || { key, customer: o.customer, orders: 0, gross: 0, bottles: 0, last: '' };
    c.orders += 1;
    c.gross += o.totals.gross;
    c.bottles += o.totals.bottles;
    if (o.createdAt > c.last) { c.last = o.createdAt; c.customer = o.customer; }
    map.set(key, c);
  }
  const list = [...map.values()].sort((a, b) => b.gross - a.gross);
  const label = (r) => `${Math.round(r * 100)} %`;
  view.innerHTML = `
    <div class="eyebrow">Admin · ${esc(ctx.W.settings.shortName)}</div>
    <h1>Odberatelia</h1>
    <p class="muted">Štandard je ${label(pricing.companyDiscount)}. Zvolená zľava sa odberateľovi uplatní automaticky v košíku na celú objednávku.</p>
    ${list.length ? list.map((c) => {
      const company = c.customer.type === 'company';
      const custom = Object.hasOwn(state.discounts, c.key);
      const rate = discountRate(c.customer, state.discounts);
      const d = new Date(c.last);
      return `<article class="cust">
        <div class="cust__top">
          <div><strong>${esc(c.customer.companyName || c.customer.name || 'Zákazník')}</strong>
            <small>${company ? `Firma · IČO ${esc(c.customer.ico || '')}` : 'Súkromná osoba'} · ${esc(c.customer.email)}</small></div>
          <span class="cust__rate ${rate ? 'is-on' : ''}">${rate ? `−${label(rate)}` : 'bez zľavy'}</span>
        </div>
        <div class="cust__stats"><span><b>${c.orders}</b> obj.</span><span><b>${c.bottles}</b> fliaš</span><span><b>${formatPrice(c.gross)}</b></span><span>naposledy ${d.getDate()}. ${d.getMonth() + 1}.</span></div>
        <div class="cust__chips">
          <button class="chip ${!custom ? 'is-on' : ''}" data-key="${esc(c.key)}" data-rate="std">Štandard ${label(company ? pricing.companyDiscount : 0)}</button>
          ${DISCOUNT_OPTIONS.map((r) => `<button class="chip ${custom && state.discounts[c.key] === r ? 'is-on' : ''}" data-key="${esc(c.key)}" data-rate="${r}">${label(r)}</button>`).join('')}
        </div>
      </article>`;
    }).join('') : '<div class="empty"><span>👥</span>Zatiaľ žiadni odberatelia.<br>Objavia sa po prvej objednávke. V Objednávkach môžeš pridať ukážkové.</div>'}`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-rate]');
    if (!b) return;
    const key = b.dataset.key;
    const c = map.get(key);
    if (b.dataset.rate === 'std') delete state.discounts[key];
    else state.discounts[key] = Number(b.dataset.rate);
    ctx.save();
    const name = c?.customer.companyName || c?.customer.name || 'odberateľa';
    ctx.toast(b.dataset.rate === 'std' ? `${name}: štandardné ceny` : `${name}: zľava ${label(Number(b.dataset.rate))} na každú objednávku`);
    customers(ctx);
  };
}

function overview(ctx) {
  const { view, state, esc, formatPrice, bottlesText } = ctx;
  const now = new Date();
  const month = dailySummary(state.orders, now, 30);
  const rows = month.slice(0, 14);
  const today = month[0];
  const yesterday = month[1];
  const week = sumDays(month.slice(0, 7));
  const all = sumDays(month);
  const max = Math.max(1, ...rows.map((r) => r.gross));
  const dayName = (r, i) => (i === 0 ? 'Dnes' : i === 1 ? 'Včera' : formatDay(r.date));
  const avg = (p) => (p.orders ? formatPrice(Math.round(p.gross / p.orders)) : '–');
  const trend = today.gross && yesterday.gross ? Math.round(((today.gross - yesterday.gross) / yesterday.gross) * 100) : null;
  const period = (title, p) => `<div class="kpi"><small>${title}</small>
      <strong>${formatPrice(p.gross)}</strong>
      <span>${p.orders} obj. · ${bottlesText(p.bottles)} · Ø ${avg(p)}</span></div>`;
  view.innerHTML = `
    <section class="ahero">
      <div class="eyebrow">Admin · ${esc(ctx.W.settings.shortName)}</div>
      <h1>Prehľad</h1>
      <div class="astats astats--3">
        <div><strong>${today.orders}</strong><small>objednávok dnes</small></div>
        <div><strong>${today.bottles}</strong><small>fliaš dnes</small></div>
        <div><strong>${formatPrice(today.gross).replace(' €', '')}</strong><small>€ dnes${trend === null ? '' : ` · ${trend >= 0 ? '+' : ''}${trend} % vs. včera`}</small></div>
      </div>
    </section>
    <div class="kpis">${period('Posledných 7 dní', week)}${period('Posledných 30 dní', all)}</div>
    <h2>Po dňoch</h2>
    <div class="days14">
      <div class="drow drow--head"><span>Deň</span><span>Obj.</span><span>Fľaše</span><span>Suma</span></div>
      ${rows.map((r, i) => `<div class="drow ${r.orders ? '' : 'is-zero'}">
        <span class="cap">${dayName(r, i)}</span><span>${r.orders}</span><span>${r.bottles}</span>
        <span><b>${r.orders ? formatPrice(r.gross) : '–'}</b><i class="dbar" style="width:${Math.round((r.gross / max) * 100)}%"></i></span>
      </div>`).join('')}
    </div>
    <p class="demo-note">Podľa dňa, kedy zákazník objednal. Sumy sú s DPH, po zľavách a vrátane dopravy. Ukážkové objednávky pridáš v Objednávkach.</p>`;
  view.onclick = null;
}
