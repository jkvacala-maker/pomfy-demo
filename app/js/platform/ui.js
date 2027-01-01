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

/**
 * Odkaz na zdieľanie z telefónu: systémové „Zdieľať“ (WhatsApp, SMS, Bluetooth, AirDrop, Nearby Share…),
 * priamo WhatsApp a SMS, e-mail a kopírovanie. `text` je sprievodná správa pred odkazom.
 */
export function copyBox(label, url, mail = '', text = '') {
  const msg = text ? `${text} ${url}` : url;
  return `<div class="box sharebox"><strong>${esc(label)}</strong>
    <input readonly value="${esc(url)}" onclick="this.select()">
    <button class="btn btn--block" type="button" data-share="${esc(url)}" data-text="${esc(text)}">📤 Zdieľať…</button>
    <div class="sharebox__row">
      <a class="btn btn--ghost btn--sm" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp</a>
      <a class="btn btn--ghost btn--sm" href="sms:?&body=${encodeURIComponent(msg)}">SMS</a>
      ${mail ? `<a class="btn btn--ghost btn--sm" href="${esc(mail)}">E-mail</a>` : ''}
      <button class="btn btn--ghost btn--sm" type="button" data-copy="${esc(url)}">Kopírovať</button>
    </div></div>`;
}

/** Systémové zdieľanie telefónu; kde nie je (počítač), skopíruje odkaz. */
export async function share(url, text = '') {
  if (navigator.share) {
    try { await navigator.share({ text: text || undefined, url }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  await copy(url);
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Odkaz skopírovaný'); } catch { toast('Odkaz označte a skopírujte ručne'); }
}
