// Načítanie vinárstva: Google tabuľka (ak je nastavená), inak zabudované CSV v app/wineries/<id>/.
import { mapWinery } from './catalog.js';

export const SHEETS = { vina: 'Vina', rozvoz: 'Rozvoz', odber: 'Odber', nastavenia: 'Nastavenia' };

export const sheetUrl = (sheetId, sheet) =>
  `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`;

export function extractSheetId(input) {
  const s = String(input ?? '').trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
}

export function pickWineryId(search, stored, ids) {
  const q = new URLSearchParams(search).get('vinarstvo');
  if (q && ids.includes(q)) return q;
  if (stored && ids.includes(stored)) return stored;
  return ids[0];
}

async function readAll(fetchText, urlOf) {
  const out = {};
  await Promise.all(Object.entries(SHEETS).map(async ([key, sheet]) => {
    out[key] = await fetchText(urlOf(sheet));
  }));
  return out;
}

/** fetchText(url) → Promise<string>; vyhodí chybu pri sieťovej chybe alebo HTTP != 200. */
export async function loadWinery(id, { fetchText, sheetId } = {}) {
  const bundled = async () => mapWinery(await readAll(fetchText, (sheet) => `wineries/${id}/${sheet}.csv`));
  if (!sheetId) return { ...(await bundled()), source: 'bundled', loadedAt: new Date().toISOString() };

  let error;
  let sheetErrors = [];
  try {
    const raw = await readAll(fetchText, (sheet) => sheetUrl(sheetId, sheet));
    if (Object.values(raw).some((t) => /^\s*</.test(t || ''))) {
      error = 'Google tabuľka nie je zdieľaná. V tabuľke daj Zdieľať → Všeobecný prístup → Ktokoľvek s odkazom → Čitateľ.';
    } else {
      const data = mapWinery(raw);
      if (data.wines.length) return { ...data, source: 'sheet', loadedAt: new Date().toISOString() };
      sheetErrors = data.errors;
      error = 'Tabuľka sa načítala, ale v hárku „Vina“ nie je žiadne platné víno. Chyby sú nižšie.';
    }
  } catch (e) {
    error = `Google tabuľku sa nepodarilo načítať (${e.message}). Skontroluj odkaz a pripojenie.`;
  }
  const b = await bundled();
  return { ...b, errors: [...sheetErrors, ...b.errors], source: 'bundled', error, loadedAt: new Date().toISOString() };
}
