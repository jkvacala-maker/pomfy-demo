// Rozvoz: zastávky z objednávok, najkratšie poradie (najbližší sused + 2-opt) a odkazy do Google / Apple Máp.

/** Vzdušná vzdialenosť v km. */
export function haversine(a, b) {
  const R = 6371;
  const r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ');
export const addressKey = (address, city) => `${norm(address)}, ${norm(city)}`.toLowerCase();

/** Objednávky → zastávky; rovnaká adresa = jedna zastávka s viacerými objednávkami. */
export function stopsFromOrders(orders) {
  const map = new Map();
  for (const o of orders) {
    const f = o.fulfilment || {};
    const key = addressKey(f.address, f.city);
    if (!map.has(key)) map.set(key, { key, address: norm(f.address), city: norm(f.city), orders: [] });
    map.get(key).orders.push(o);
  }
  return [...map.values()];
}

/** Dĺžka trasy cez body v danom poradí (km). */
export function pathLength(points, loop = false) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
  if (loop && points.length > 1) d += haversine(points[points.length - 1], points[0]);
  return d;
}

/**
 * Najkratšie poradie zastávok so začiatkom v `start`. `loop` = návrat na štart.
 * Vracia indexy zastávok v poradí jazdy. Pre pilot (do ~30 zastávok) stačí najbližší sused + 2-opt.
 */
export function optimizeOrder(start, stops, loop = true) {
  const n = stops.length;
  if (n <= 1) return stops.map((_, i) => i);
  // Najbližší sused
  const left = new Set(stops.map((_, i) => i));
  const order = [];
  let cur = start;
  while (left.size) {
    let best = -1;
    let bestD = Infinity;
    for (const i of left) {
      const d = haversine(cur, stops[i]);
      if (d < bestD) { bestD = d; best = i; }
    }
    order.push(best);
    left.delete(best);
    cur = stops[best];
  }
  // 2-opt: otočenie úseku, kým sa trasa skracuje (štart je pevný).
  const pts = (ord) => [start, ...ord.map((i) => stops[i])];
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = 0; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const cand = [...order.slice(0, i), ...order.slice(i, k + 1).reverse(), ...order.slice(k + 1)];
        if (pathLength(pts(cand), loop) + 1e-9 < pathLength(pts(order), loop)) { order.splice(0, n, ...cand); improved = true; }
      }
    }
  }
  // Okružná trasa je rovnako dlhá oboma smermi: začnime bližšou zastávkou.
  if (loop && haversine(start, stops[order[0]]) > haversine(start, stops[order[n - 1]])) order.reverse();
  return order;
}

const q = (s) => encodeURIComponent(s);

/**
 * Odkazy do Google Máp. Google v odkaze zvládne 9 medzizastávok, dlhší rozvoz rozdelíme na úseky
 * (každý úsek začína tam, kde skončil predchádzajúci).
 */
export function googleLinks(start, stops, end = null, perLink = 9) {
  const all = [...stops];
  if (end) all.push(end);
  const links = [];
  let from = start;
  for (let i = 0; i < all.length; i += perLink + 1) {
    const chunk = all.slice(i, i + perLink + 1);
    const dest = chunk[chunk.length - 1];
    const via = chunk.slice(0, -1);
    links.push(`https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${q(from)}&destination=${q(dest)}${via.length ? `&waypoints=${via.map(q).join('%7C')}` : ''}`);
    from = dest;
  }
  return links;
}

/** Apple Mapy: trasa cez viac zastávok (formát saddr/daddr „to:“) a odkaz na jednu zastávku. */
export function appleLink(start, stops, end = null) {
  const all = [...stops, ...(end ? [end] : [])];
  return `https://maps.apple.com/?dirflg=d&saddr=${q(start)}&daddr=${all.map(q).join('+to:')}`;
}
export const appleStop = (place) => `https://maps.apple.com/?dirflg=d&daddr=${q(place)}`;
export const googleStop = (place) => `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${q(place)}`;

/** Geokódovanie cez OpenStreetMap (Nominatim): najprv celá adresa, potom len obec. Výsledky si pamätá `cache`. */
export async function geocode(place, { fetch: doFetch = (...a) => globalThis.fetch(...a), cache = new Map(), city = '' } = {}) {
  const key = place.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const ask = async (text) => {
    const res = await doFetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=sk,cz,at,hu&accept-language=sk&q=${q(text)}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    return data[0] ? { lat: Number(data[0].lat), lon: Number(data[0].lon) } : null;
  };
  let hit = await ask(place);
  let approx = false;
  if (!hit && city) { hit = await ask(city); approx = Boolean(hit); }
  const out = hit ? { ...hit, approx } : null;
  cache.set(key, out);
  return out;
}
