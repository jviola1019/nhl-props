// Calendar arithmetic. League days are Eastern; display days follow the reader's zone.
export const EASTERN = 'America/New_York';
const HOUR = 3600000;
const cache = new Map();

function format(zone, options) {
  const key = zone + JSON.stringify(options);
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat('en-US', { timeZone: zone, ...options }));
  return cache.get(key);
}

/** YYYY-MM-DD of an instant in a zone. */
export function dayKey(stamp, zone = EASTERN) {
  const parts = format(zone, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(stamp);
  return ['year', 'month', 'day'].map((type) => parts.find((p) => p.type === type).value).join('-');
}

export const addDays = (key, n) => new Date(Date.parse(`${key}T12:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10);
export const validDay = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key || '') && Number.isFinite(Date.parse(`${key}T12:00Z`)) && addDays(key, 0) === key;
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00Z`) - Date.parse(`${a}T12:00Z`)) / (24 * HOUR));

/** Every league day touched by the next 24 hours. Uses elapsed time, so clock changes cannot drop a game. */
export function rollingDays(now, zone = EASTERN) {
  const days = [], last = dayKey(now + 24 * HOUR - 1, zone);
  for (let day = dayKey(now, zone); day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}
export const inNext24 = (start, now) => start > now && start < now + 24 * HOUR;

export const clockTime = (stamp, zone) => format(zone, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(stamp);
export const dayName = (key, long = true) => format('UTC', { weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric' }).format(Date.parse(`${key}T12:00Z`));
export const fullStamp = (stamp, zone) => format(zone, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(stamp);

export function ago(ms) {
  if (!Number.isFinite(ms)) return 'never';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}
