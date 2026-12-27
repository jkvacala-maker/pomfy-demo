// Stav appky v localStorage telefónu. Poškodené dáta → čistý štart.
const KEYS = { age: 'pomfy.age', account: 'pomfy.account', cart: 'pomfy.cart', mode: 'pomfy.mode', orders: 'pomfy.orders' };

function read(key, fallback, check) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return check(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isOrder = (o) => isObj(o) && typeof o.id === 'string' && isObj(o.items) && isObj(o.slot) && typeof o.slot.date === 'string';

export function loadState() {
  return {
    age: read(KEYS.age, false, (v) => v === true),
    account: read(KEYS.account, null, (v) => isObj(v) && (v.type === 'person' || v.type === 'company')),
    cart: read(KEYS.cart, {}, (v) => isObj(v) && Object.values(v).every((q) => Number.isInteger(q) && q > 0)),
    mode: read(KEYS.mode, null, (v) => v === 'person' || v === 'company'),
    orders: read(KEYS.orders, [], (v) => Array.isArray(v) && v.every(isOrder)),
  };
}

export function saveState(state) {
  try {
    localStorage.setItem(KEYS.age, JSON.stringify(state.age));
    localStorage.setItem(KEYS.account, JSON.stringify(state.account));
    localStorage.setItem(KEYS.cart, JSON.stringify(state.cart));
    localStorage.setItem(KEYS.mode, JSON.stringify(state.mode ?? null));
    localStorage.setItem(KEYS.orders, JSON.stringify(state.orders ?? []));
  } catch { /* súkromný režim Safari: appka funguje, len si nič nepamätá */ }
}
