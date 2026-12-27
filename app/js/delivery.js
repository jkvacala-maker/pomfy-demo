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

export const regionOf = (id) => REGIONS.find((r) => r.id === id) || REGIONS.find((r) => r.id === 'ostatne');

export function deliverySlots(regionId, now, weeks = 3) {
  const region = regionOf(regionId);
  const out = [];
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weeks * 7);
  for (; day <= end; day.setDate(day.getDate() + 1)) {
    if (!region.days.includes(day.getDay()) || isHoliday(day)) continue;
    const cutoff = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, CUTOFF_HOUR);
    if (now >= cutoff) continue;
    const windows = WINDOWS.map((label, i) => ({ label, free: (day.getDate() * 7 + i * 3) % 5 !== 0 }));
    if (!windows.some((w) => w.free)) windows[1].free = true;
    out.push({ date: isoDate(day), weekday: day.getDay(), windows });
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
