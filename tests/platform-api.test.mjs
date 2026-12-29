import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi, parseAuthHash, authError } from '../app/js/platform/api.js';

const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
function fakeServer(routes) {
  const calls = [];
  const fetch = async (url, opts) => {
    calls.push({ url, ...opts, body: opts.body ? JSON.parse(opts.body) : undefined });
    const path = url.replace('https://x.supabase.co', '');
    const handler = Object.entries(routes).find(([k]) => path.startsWith(k));
    const [status, body] = handler ? handler[1](path, opts) : [404, { message: 'nenájdené' }];
    return { ok: status < 400, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) };
  };
  return { fetch, calls };
}
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };

test('parseAuthHash reads tokens from the magic link fragment', () => {
  assert.deepEqual(parseAuthHash('#access_token=A&refresh_token=R&expires_in=3600&type=magiclink'), { access_token: 'A', refresh_token: 'R', expires_in: 3600, expires_at: null });
  assert.equal(parseAuthHash('#/v/pomfy'), null);
});

test('verify stores the session and later calls send the bearer token and apikey', async () => {
  const token = jwt({ sub: 'u1', email: 'eva@x.sk' });
  const s = fakeServer({
    '/auth/v1/verify': () => [200, { access_token: token, refresh_token: 'r1', expires_in: 3600, user: { id: 'u1', email: 'eva@x.sk' } }],
    '/rest/v1/rpc/my_access': () => [200, []],
  });
  const storage = memStorage();
  const api = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s.fetch, storage, now: () => 1_000_000_000_000 });
  const user = await api.auth.verify('eva@x.sk', '123 456');
  assert.deepEqual(user, { id: 'u1', email: 'eva@x.sk' });
  assert.equal(s.calls[0].body.token, '123456');
  await api.rpc('my_access');
  assert.equal(s.calls[1].headers.Authorization, `Bearer ${token}`);
  assert.equal(s.calls[1].headers.apikey, 'pk');
  const again = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s.fetch, storage });
  assert.equal(again.auth.user().email, 'eva@x.sk', 'session prežije znovunačítanie');
});

test('expired session is refreshed once before the call; failed refresh logs out', async () => {
  let t = 1_000_000_000_000;
  const s = fakeServer({
    '/auth/v1/verify': () => [200, { access_token: jwt({ sub: 'u1' }), refresh_token: 'r1', expires_in: 60 }],
    '/auth/v1/token': () => [200, { access_token: jwt({ sub: 'u1' }) + 'x', refresh_token: 'r2', expires_in: 3600 }],
    '/rest/v1/wines': () => [200, []],
  });
  const api = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s.fetch, storage: memStorage(), now: () => t });
  await api.auth.verify('a@b.sk', '1');
  t += 120_000;
  await Promise.all([api.select('wines', { select: 'id' }), api.select('wines', { select: 'id' })]);
  assert.equal(s.calls.filter((c) => c.url.includes('/auth/v1/token')).length, 1);
  assert.match(s.calls.at(-1).headers.Authorization, /x$/);

  const s2 = fakeServer({ '/auth/v1/verify': () => [200, { access_token: jwt({ sub: 'u1' }), refresh_token: 'r1', expires_in: 60 }], '/auth/v1/token': () => [400, { error: 'invalid_grant' }], '/rest/v1/wines': () => [200, []] });
  const api2 = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s2.fetch, storage: memStorage(), now: () => t });
  await api2.auth.verify('a@b.sk', '1');
  t += 120_000;
  await api2.select('wines');
  assert.equal(api2.auth.user(), null);
  assert.equal(s2.calls.at(-1).headers.Authorization, undefined, 'po neúspešnej obnove ide dotaz anonymne');
});

test('server errors carry the Slovak message and the SQL error code', async () => {
  const s = fakeServer({ '/rest/v1/rpc/place_order': () => [400, { code: 'P0001', message: 'na sklade je len 2 fl. vína Rizling' }] });
  const api = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s.fetch, storage: memStorage() });
  await assert.rejects(api.rpc('place_order', {}), (e) => e.code === 'P0001' && /len 2 fl/.test(e.message));
});

test('query helpers build PostgREST URLs', async () => {
  const s = fakeServer({ '/rest/v1/': () => [200, []] });
  const api = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s.fetch, storage: memStorage() });
  await api.select('wines', { select: 'id,name', winery_id: 'eq.W', order: 'sort' });
  await api.update('customer_links', { id: 'eq.L' }, { status: 'approved' });
  await api.upsert('profiles', { user_id: 'u', name: 'Eva' }, 'user_id');
  assert.equal(s.calls[0].url, 'https://x.supabase.co/rest/v1/wines?select=id%2Cname&winery_id=eq.W&order=sort');
  assert.equal(s.calls[1].method, 'PATCH');
  assert.equal(s.calls[1].url, 'https://x.supabase.co/rest/v1/customer_links?id=eq.L');
  assert.match(s.calls[2].headers.Prefer, /merge-duplicates/);
});

test('authError explains an expired or reused e-mail link in Slovak', () => {
  const hash = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=';
  assert.match(authError(hash), /neplatný alebo už bol použitý/);
  assert.match(authError('?error=access_denied&error_code=otp_expired'), /neplatný/);
  assert.match(authError('Token has expired or is invalid'), /neplatný/);
  assert.match(authError('email rate limit exceeded'), /Príliš veľa e-mailov/);
  assert.match(authError('Email address "x@y.sk" not authorized'), /pozvaným testerom/);
  assert.equal(authError('#/prihlasenie'), null);
  assert.equal(authError('#access_token=A&refresh_token=R'), null);
  assert.equal(authError(''), null);
});

test('password login (demo accounts) uses the password grant and stores the session', async () => {
  const token = jwt({ sub: 'd1', email: 'demo-jana@example.com' });
  const s = fakeServer({ '/auth/v1/token': () => [200, { access_token: token, refresh_token: 'r', expires_in: 3600 }] });
  const api = createApi({ url: 'https://x.supabase.co', key: 'pk', fetch: s.fetch, storage: memStorage(), now: () => 1_000_000_000_000 });
  const user = await api.auth.password('demo-jana@example.com', 'tajne');
  assert.deepEqual(user, { id: 'd1', email: 'demo-jana@example.com' });
  assert.match(s.calls[0].url, /grant_type=password/);
  assert.deepEqual(s.calls[0].body, { email: 'demo-jana@example.com', password: 'tajne' });
});
