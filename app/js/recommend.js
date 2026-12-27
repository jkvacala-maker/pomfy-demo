// Sprievodca chuťou: 4 otázky → bodovanie → top 3 vína s vysvetlením.

export const QUESTIONS = [
  {
    id: 'color',
    title: 'Na aké víno máš dnes chuť?',
    options: [
      { value: 'white', label: 'Biele', emoji: '🥂' },
      { value: 'red', label: 'Červené', emoji: '🍷' },
      { value: 'rose', label: 'Ružové', emoji: '🌸' },
      { value: 'sparkling', label: 'Perlivé', emoji: '✨' },
      { value: 'any', label: 'Prekvap ma', emoji: '🎲' },
    ],
  },
  {
    id: 'sweetness',
    title: 'Suché alebo s jemnou sladkosťou?',
    options: [
      { value: 'dry', label: 'Suché', emoji: '🍋' },
      { value: 'offdry', label: 'Polosuché', emoji: '🍐' },
      { value: 'semisweet', label: 'Polosladké', emoji: '🍯' },
    ],
  },
  {
    id: 'body',
    title: 'Ľahké a svieže, alebo plné?',
    options: [
      { value: 1, label: 'Ľahké a svieže', emoji: '🌿' },
      { value: 2, label: 'Niečo medzi', emoji: '⚖️' },
      { value: 3, label: 'Plné a bohaté', emoji: '🪵' },
    ],
  },
  {
    id: 'pairing',
    title: 'K čomu ho budeš piť?',
    options: [
      { value: 'maso', label: 'Mäso, gril', emoji: '🥩' },
      { value: 'hydina', label: 'Hydina', emoji: '🍗' },
      { value: 'ryba', label: 'Ryba', emoji: '🐟' },
      { value: 'syry', label: 'Syry', emoji: '🧀' },
      { value: 'zelenina', label: 'Šalát, zelenina', emoji: '🥗' },
      { value: 'dezert', label: 'Dezert', emoji: '🍰' },
      { value: 'aperitiv', label: 'Aperitív', emoji: '🫒' },
      { value: 'oslava', label: 'Oslava', emoji: '🎉' },
      { value: 'darcek', label: 'Na darček', emoji: '🎁' },
      { value: 'any', label: 'Len tak', emoji: '🛋️' },
    ],
  },
];

const SWEET_ORDER = ['dry', 'offdry', 'semisweet'];
const COLOR_TEXT = { white: 'biele', red: 'červené', rose: 'ružové', sparkling: 'perlivé' };
const SWEET_TEXT = { dry: 'suché', offdry: 'polosuché', semisweet: 'polosladké' };
const BODY_TEXT = { 1: 'ľahké a svieže', 2: 'stredne plné', 3: 'plné a bohaté' };
const PAIR_TEXT = {
  maso: 'sedí k mäsu', hydina: 'sedí k hydine', ryba: 'sedí k rybe', syry: 'sedí k syrom',
  zelenina: 'sedí k zelenine', dezert: 'sedí k dezertu', aperitiv: 'skvelé ako aperitív',
  oslava: 'na oslavu ako stvorené', darcek: 'pekný darček',
};

function score(t, a) {
  let s = 0;
  const reasons = [];
  if (a.color === 'any') s += 2;
  else if (t.color === a.color) { s += 4; reasons.push(COLOR_TEXT[t.color]); }

  const d = Math.abs(SWEET_ORDER.indexOf(t.sweetness) - SWEET_ORDER.indexOf(a.sweetness));
  if (d === 0) { s += 3; reasons.push(SWEET_TEXT[t.sweetness]); } else if (d === 1) s += 1;

  const b = Math.abs(t.body - Number(a.body));
  if (b === 0) { s += 2; reasons.push(BODY_TEXT[t.body]); } else if (b === 1) s += 1;

  if (a.pairing === 'any') s += 1;
  else if (t.foods.includes(a.pairing) || t.occasions.includes(a.pairing)) {
    s += 2; reasons.push(PAIR_TEXT[a.pairing]);
  }
  return { s, reasons };
}

/** @returns {Array<{wine, score:number, reasons:string[]}>} najviac 3, najlepšie prvé */
export function recommend(wines, taste, answers) {
  return wines
    .filter((w) => w.inStock !== false && taste[w.slug])
    .map((wine) => {
      const { s, reasons } = score(taste[wine.slug], answers);
      return { wine, score: s, reasons };
    })
    .sort((x, y) => y.score - x.score || x.wine.price - y.wine.price)
    .slice(0, 3);
}
