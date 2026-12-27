// Termíny rozvozu pre firmy: dni podľa regiónu, uzávierka deň vopred o 14:00, bez sviatkov.

export const REGIONS = [
  { id: 'bratislava', label: 'Bratislava a okolie', days: [2, 5] },
  { id: 'male-karpaty', label: 'Malé Karpaty (Pezinok, Modra, Senec)', days: [3] },
  { id: 'trnava', label: 'Trnava', days: [4] },
  { id: 'nitra', label: 'Nitra', days: [5] },
  { id: 'ostatne', label: 'Ostatné Slovensko (po dohode)', days: [5] },
];
export const WINDOWS = ['8:00 – 11:00', '13:00 – 16:00'];
export const CUTOFF_HOUR = 14;

const HOLIDAYS = ['01-01', '01-06', '05-01', '05-08', '07-05', '08-29', '09-01', '09-15', '11-01', '11-17', '12-24', '12-25', '12-26'];
const DAYS = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'];

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isHoliday = (d) => HOLIDAYS.includes(`${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);

/** Región podľa id; pri vlastných regiónoch vinárstva je záloha „ostatne“, inak prvý región. */
export function regionOf(id, regions = REGIONS) {
  return regions.find((r) => r.id === id) || regions.find((r) => r.id === 'ostatne') || regions[0] || REGIONS[4];
}

/** opts: {regions, cutoffHour} z tabuľky vinárstva. */
export function deliverySlots(regionId, now, weeks = 3, opts = {}) {
  const region = regionOf(regionId, opts.regions?.length ? opts.regions : REGIONS);
  const labels = region.windows?.length ? region.windows : WINDOWS;
  const cutoffHour = opts.cutoffHour ?? CUTOFF_HOUR;
  const out = [];
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weeks * 7);
  for (; day <= end; day.setDate(day.getDate() + 1)) {
    if (!region.days.includes(day.getDay()) || isHoliday(day)) continue;
    const cutoff = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, cutoffHour);
    if (now >= cutoff) continue;
    const windows = labels.map((label, i) => ({ label, free: (day.getDate() * 7 + i * 3) % 5 !== 0 }));
    if (!windows.some((w) => w.free)) windows[windows.length - 1].free = true;
    out.push({ date: isoDate(day), weekday: day.getDay(), windows });
  }
  return out;
}

/** Osobný odber: dni podľa otváracích hodín [{day, label}], od zajtra, bez sviatkov. */
export function pickupSlots(pickup, now, days = 14) {
  const out = [];
  for (let i = 1; i <= days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if (isHoliday(d)) continue;
    const hours = pickup.filter((p) => p.day === d.getDay());
    if (!hours.length) continue;
    out.push({ date: isoDate(d), weekday: d.getDay(), windows: hours.map((h) => ({ label: h.label, free: true })) });
  }
  return out;
}

export function formatDay(date) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAYS[dt.getDay()]} ${d}. ${m}.`;
}

const WHEN = ['v nedeľu', 'v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu'];
export function formatWhen(date) {
  const [y, m, d] = date.split('-').map(Number);
  return `${WHEN[new Date(y, m - 1, d).getDay()]} ${d}. ${m}.`;
}
