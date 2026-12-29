// Tenký klient pre Supabase (Auth + PostgREST) bez knižníc. Session v localStorage, obnova tokenu pred expiráciou.
const SESSION_KEY = 'vp.session';

function decodeJwt(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(Array.from(atob(part), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
    return JSON.parse(json);
  } catch {
    return {};
  }
}

/** Tokeny z URL po kliknutí na odkaz v e-maile (#access_token=…&refresh_token=…). */
export function parseAuthHash(hash) {
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (!p.get('access_token') || !p.get('refresh_token')) return null;
  return { access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: Number(p.get('expires_in')) || 3600, expires_at: Number(p.get('expires_at')) || null };
}

/** Chyba prihlásenia po slovensky: z adresy po kliknutí na odkaz (#error=…) alebo zo správy servera. */
export function authError(text) {
  const raw = String(text || '');
  if (!raw) return null;
  const p = new URLSearchParams(raw.replace(/^[#?]/, '').replace(/^\/[^?#]*\?/, ''));
  const code = p.get('error_code') || '';
  const desc = p.get('error_description') || (p.has('error') ? p.get('error') : '');
  const msg = `${code} ${desc}`.trim() || (/^[#?]|[=&]/.test(raw) ? '' : raw);
  if (!msg) return null;
  if (/otp_expired|invalid or has expired|has expired or is invalid/i.test(msg)) return 'Odkaz alebo kód je neplatný alebo už bol použitý. Pošlite si nový e-mail a kliknite len na najnovší odkaz.';
  if (/rate limit|only request this after/i.test(msg)) return 'Príliš veľa e-mailov za krátky čas. Skúste to znova o hodinu (pilot má limit pár prihlasovacích e-mailov za hodinu).';
  if (/not authorized/i.test(msg)) return 'Na tento e-mail zatiaľ nevieme poslať prihlásenie: pilot posiela e-maily len pozvaným testerom (členom tímu v Supabase).';
  return desc || msg;
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createApi({ url, key, fetch: doFetch = (...a) => globalThis.fetch(...a), storage = globalThis.localStorage, now = () => Date.now() }) {
  let session = null;
  try {
    const s = JSON.parse(storage.getItem(SESSION_KEY));
    session = s && s.access_token ? s : null;
  } catch {
    session = null;
  }
  const save = (s) => {
    session = s;
    storage.setItem(SESSION_KEY, JSON.stringify(s));
  };
  const toSession = (t) => {
    const claims = decodeJwt(t.access_token);
    return {
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      expires_at: t.expires_at || Math.floor(now() / 1000) + Number(t.expires_in || 3600),
      user: { id: t.user?.id || claims.sub, email: t.user?.email || claims.email || '' },
    };
  };

  async function raw(path, { method = 'GET', body, headers = {}, token } = {}) {
    const h = { apikey: key, 'Content-Type': 'application/json', ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    const res = await doFetch(url + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const msg = (data && (data.message || data.msg || data.error_description || data.error)) || `Chyba servera (${res.status})`;
      throw new ApiError(msg, res.status, data?.code || data?.error_code);
    }
    return data;
  }

  let refreshing = null;
  async function fresh() {
    if (!session) return null;
    if (session.expires_at - 60 > now() / 1000) return session.access_token;
    refreshing ||= raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
      .then((t) => save(toSession(t)))
      .catch(() => save(null))
      .finally(() => { refreshing = null; });
    await refreshing;
    return session?.access_token || null;
  }

  const call = async (path, opts = {}) => raw(path, { ...opts, token: await fresh() });
  const qs = (params) => new URLSearchParams(params).toString();

  return {
    auth: {
      user: () => session?.user || null,
      sendCode: (email, redirectTo) => raw(`/auth/v1/otp${redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : ''}`, { method: 'POST', body: { email, create_user: true } }),
      async verify(email, code) {
        const t = await raw('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token: String(code).replace(/\s+/g, '') } });
        save(toSession(t));
        return session.user;
      },
      // Testovacie účty pilotu: prihlásenie heslom z odkazu (#/demo?e=…&p=…).
      async password(email, password) {
        const t = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
        save(toSession(t));
        return session.user;
      },
      fromHash(hash) {
        const t = parseAuthHash(hash);
        if (!t) return false;
        save(toSession(t));
        return true;
      },
      async signOut() {
        try { await call('/auth/v1/logout', { method: 'POST' }); } catch { /* odhlásime aj tak */ }
        save(null);
      },
    },
    select: (table, params = {}) => call(`/rest/v1/${table}?${qs(params)}`),
    rpc: (fn, args = {}) => call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args }),
    insert: (table, row) => call(`/rest/v1/${table}`, { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } }),
    upsert: (table, row, onConflict) => call(`/rest/v1/${table}?on_conflict=${onConflict}`, { method: 'POST', body: row, headers: { Prefer: 'return=minimal,resolution=merge-duplicates' } }),
    update: (table, filter, patch) => call(`/rest/v1/${table}?${qs(filter)}`, { method: 'PATCH', body: patch, headers: { Prefer: 'return=minimal' } }),
    remove: (table, filter) => call(`/rest/v1/${table}?${qs(filter)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }),
  };
}
