// Stav appky v localStorage, oddelene pre každé vinárstvo (<id>.cart …). Poškodené dáta → čistý štart.
const FIELDS = ['age', 'account', 'cart', 'mode', 'orders', 'sheetId', 'discounts'];
const STORAGE_KEY = { age: 'age', account: 'account', cart: 'cart', mode: 'mode', orders: 'orders', sheetId: 'sheet', discounts: 'discounts' };
const RATES = [0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.5];
const STATUSES = ['new', 'preparing', 'ready', 'shipped', 'done'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isOrder = (o) => isObj(o) && typeof o.id === 'string' && STATUSES.includes(o.status) && isObj(o.items)
  && Array.isArray(o.lines) && isObj(o.fulfilment) && isObj(o.picked) && isObj(o.totals);

const RULES = {
  age: [false, (v) => v === true],
  account: [null, (v) => isObj(v) && (v.type === 'person' || v.type === 'company')],
  cart: [{}, (v) => isObj(v) && Object.values(v).every((q) => Number.isInteger(q) && q > 0)],
  mode: [null, (v) => v === 'person' || v === 'company'],
  orders: [[], (v) => Array.isArray(v)],
  sheetId: ['', (v) => typeof v === 'string'],
  discounts: [{}, (v) => isObj(v) && Object.values(v).every((r) => RATES.includes(r))],
};

function read(key, field) {
  const [fallback, check] = RULES[field];
  try {
    const v = JSON.parse(localStorage.getItem(key));
    if (!check(v)) return structuredClone(fallback);
    return field === 'orders' ? v.filter(isOrder) : v;
  } catch {
    return structuredClone(fallback);
  }
}

// Osobné polia patria jednej appke (zákazník / firma), objednávky, zľavy a tabuľka sú spoločné pre vinárstvo.
const PERSONAL = ['age', 'account', 'cart', 'mode'];
const keyFor = (f, prefix, scope) => `${prefix}${scope && PERSONAL.includes(f) ? `.${scope}` : ''}.${STORAGE_KEY[f]}`;

export function loadState(prefix = 'pomfy', scope = '') {
  return Object.fromEntries(FIELDS.map((f) => [f, read(keyFor(f, prefix, scope), f)]));
}

export function saveState(state, prefix = 'pomfy', scope = '') {
  try {
    for (const f of FIELDS) localStorage.setItem(keyFor(f, prefix, scope), JSON.stringify(state[f] ?? RULES[f][0]));
  } catch { /* súkromný režim Safari: appka funguje, len si nič nepamätá */ }
}
