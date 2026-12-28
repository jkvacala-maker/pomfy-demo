// Spoločné kúsky UI platformy (bez stavu).
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function field(name, label, value = '', { type = 'text', err = '', extra = '' } = {}) {
  return `<div class="field ${err ? 'has-err' : ''}"><label for="f-${name}">${label}</label>
    <input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>${err ? `<span class="err">${esc(err)}</span>` : ''}</div>`;
}

export function select(name, label, options, value) {
  return `<div class="field"><label for="f-${name}">${label}</label><select id="f-${name}" name="${name}">
    ${options.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
}

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600);
}

export const STATUS_CLASS = { new: 'st-new', preparing: 'st-prep', ready: 'st-ready', shipped: 'st-ship', done: 'st-done', cancelled: 'st-cancel' };
export const ICON = { delivery: '🚚', courier: '📦', pickup: '🏠' };
export const TYPE = { delivery: 'Rozvoz', courier: 'Kuriér', pickup: 'Osobný odber' };

export const errorBox = (e) => `<div class="notice notice--static notice--err">⚠️ ${esc(e?.message || e)}</div>`;

/** Odkaz, ktorý otvorí e-mail s pozvánkou (aplikácia nič neposiela sama). */
export const mailto = (email, subject, body) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export function copyBox(label, url, mail) {
  return `<div class="box sharebox"><strong>${esc(label)}</strong>
    <input readonly value="${esc(url)}" onclick="this.select()">
    <div class="two"><button class="btn btn--ghost" type="button" data-copy="${esc(url)}">Kopírovať odkaz</button>
    ${mail ? `<a class="btn" href="${esc(mail)}">Poslať e-mailom</a>` : ''}</div></div>`;
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Odkaz skopírovaný'); } catch { toast('Odkaz označte a skopírujte ručne'); }
}
