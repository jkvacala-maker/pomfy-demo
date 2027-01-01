// Prehľad predaja: obdobia, súčty za osoby / firmy a najpredávanejšie vína po mesiacoch.

export const PERIODS = [
  ['7d', 'Posledných 7 dní'],
  ['30d', 'Posledných 30 dní'],
  ['mesiac', 'Aktuálny mesiac'],
  ['rok', 'Aktuálny rok'],
];
export const SEGMENTS = [['all', 'Spolu'], ['p', 'Osoby'], ['c', 'Firmy']];
const MONTHS = ['január', 'február', 'marec', 'apríl', 'máj', 'jún', 'júl', 'august', 'september', 'október', 'november', 'december'];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Obdobie → { key, label, from, to } (dátumy YYYY-MM-DD, vrátane oboch koncov). */
export function periodRange(key, today = new Date()) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const k = PERIODS.some((p) => p[0] === key) ? key : '30d';
  const back = (n) => new Date(t.getFullYear(), t.getMonth(), t.getDate() - n);
  const from = k === '7d' ? back(6) : k === '30d' ? back(29) : k === 'mesiac' ? new Date(t.getFullYear(), t.getMonth(), 1) : new Date(t.getFullYear(), 0, 1);
  return { key: k, label: PERIODS.find((p) => p[0] === k)[1], from: iso(from), to: iso(t) };
}

export const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };

const sum = (rows, f) => rows.reduce((n, r) => n + (Number(r[f]) || 0), 0);

/**
 * Odpoveď sales_report → podklady pre obrazovku a PDF.
 * series: po dňoch (do 62 dní), inak po mesiacoch. months: vína zoradené podľa zvoleného segmentu.
 */
export function reportView(raw, segment = 'all', top = 10) {
  const days = raw?.days || [];
  const wines = raw?.wines || [];
  const seg = SEGMENTS.some((s) => s[0] === segment) ? segment : 'all';
  const kpi = (pre) => {
    const orders = sum(days, `${pre}orders`);
    const gross = sum(days, `${pre}gross`);
    return { orders, gross, avg: orders ? Math.round(gross / orders) : 0 };
  };
  const totals = { all: { ...kpi(''), bottles: sum(days, 'bottles') }, p: kpi('p_'), c: kpi('c_') };
  const byMonth = days.length > 62;
  const buckets = new Map();
  for (const d of days) {
    const key = byMonth ? d.day.slice(0, 7) : d.day;
    const b = buckets.get(key) || { key, orders: 0, bottles: 0, gross: 0, p_gross: 0, c_gross: 0 };
    for (const f of ['orders', 'bottles', 'gross', 'p_gross', 'c_gross']) b[f] += Number(d[f]) || 0;
    buckets.set(key, b);
  }
  const series = [...buckets.values()].sort((a, b) => b.key.localeCompare(a.key));
  const rank = (list) => {
    const m = new Map();
    for (const x of list) {
      const w = m.get(x.wine) || { wine: x.wine, name: x.name, all: 0, p: 0, c: 0, revenue: 0 };
      w[x.seg] += x.bottles;
      w.all += x.bottles;
      if (seg === 'all' || seg === x.seg) w.revenue += x.revenue;
      m.set(x.wine, w);
    }
    return [...m.values()].filter((w) => w[seg] > 0).sort((a, b) => b[seg] - a[seg] || a.name.localeCompare(b.name)).slice(0, top);
  };
  const monthKeys = [...new Set(wines.map((x) => x.month))].sort().reverse();
  const months = monthKeys.map((k) => ({ key: k, label: monthLabel(k), wines: rank(wines.filter((x) => x.month === k)) }));
  return { totals, byMonth, series, months, overall: rank(wines), segment: seg };
}
