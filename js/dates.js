// Dates are plain 'YYYY-MM-DD' strings in the person's own time zone.
import { settings } from './store.js';
import { locale } from './i18n.js';
import { pad } from './ui.js';

export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const add = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
export const isKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k || '') && key(parse(k)) === k;

// Writing at half past midnight still belongs to the evening before.
export function todayKey(now = new Date()) {
  const d = new Date(now);
  d.setHours(d.getHours() - (settings.dayEnds ?? 4));
  return key(d);
}

export const monday = (k) => add(k, -((parse(k).getDay() + 6) % 7));
export const firstOfMonth = (k) => `${k.slice(0, 8)}01`;
export function addMonths(k, n) {
  const d = parse(firstOfMonth(k));
  d.setMonth(d.getMonth() + n);
  return key(d);
}
export const daysInMonth = (k) => { const d = parse(k); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const formats = new Map(); // making one is slow, and a year needs hundreds
export function inText(k, opts) { // as written mid-sentence
  const id = locale() + JSON.stringify(opts);
  if (!formats.has(id)) formats.set(id, new Intl.DateTimeFormat(locale(), opts));
  return formats.get(id).format(parse(k));
}
export const fmt = (k, opts) => cap(inText(k, opts));
export const longDate = (k) => fmt(k, { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (k) => fmt(k, { weekday: 'short', day: 'numeric', month: 'short' });
export const monthName = (k) => fmt(k, { month: 'long', year: 'numeric' });
