// Shared state, saved preferences and the refresh loop.
import { EASTERN } from './engine/time.js';

const DEFAULTS = { odds: 'american', zone: 'America/Chicago', theme: 'auto', contracts: 100, auto: true, columns: ['fair', 'strip', 'cost', 'ev', 'state'], original: false };
const KEYS = { settings: 'icewire-settings-v2', watch: 'icewire-watch-v1', meta: 'icewire-watch-meta-v2', log: 'icewire-log-v1' };
export const LOG_LIMIT = 1000, WATCH_LIMIT = 250;

function read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); state.storage = true; } catch { state.storage = false; } }

const kept = read(KEYS.settings, {}), old = read(KEYS.watch, []), meta = read(KEYS.meta, {}), log = read(KEYS.log, []);
export const state = {
  settings: { ...DEFAULTS, ...(kept && typeof kept === 'object' ? kept : {}) }, storage: true, online: navigator.onLine !== false,
  model: null, modelError: '', validation: null, ledger: null, logs: new Map(),
  days: new Map(), calendar: [], games: new Map(), injuries: { rows: [], readAt: 0, error: '' },
  listings: new Map(), books: new Map(), summaries: new Map(),
  watch: new Map((Array.isArray(old) ? old : []).filter((id) => typeof id === 'string').slice(-WATCH_LIMIT).map((id) => [id, meta?.[id] || null])), log: Array.isArray(log) ? log : [],
};
export const zone = () => (state.settings.zone === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone || EASTERN : state.settings.zone);

const listeners = new Set();
let queued = null;
/** Tell the page something changed. Several changes in one frame cause one redraw. */
export function changed(topic) {
  if (!queued) { queued = new Set(); requestAnimationFrame(() => { const topics = queued; queued = null; for (const fn of listeners) fn(topics); }); }
  queued.add(topic);
}
/** Wait until changes already announced are on screen. */
export const settled = () => (queued ? new Promise((done) => requestAnimationFrame(done)) : Promise.resolve());
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function setting(name, value) { state.settings[name] = value; save(KEYS.settings, state.settings); changed('settings'); }
function keep() { save(KEYS.watch, [...state.watch.keys()]); save(KEYS.meta, Object.fromEntries([...state.watch].filter(([, v]) => v))); changed('watch'); }
export function toggleWatch(id, details) {
  if (state.watch.has(id)) state.watch.delete(id);
  else if (state.watch.size >= WATCH_LIMIT) return 'full';
  else state.watch.set(id, details);
  keep();
  return state.watch.has(id) ? 'added' : 'removed';
}
export function renameWatch(from, to, details) { state.watch = new Map([...state.watch].map(([id, d]) => (id === from ? [to, d || details] : [id, d]))); keep(); }
/** Local forward test. Entries stay in this browser. The same prop is recorded at most once every ten minutes. */
export function record(entry) {
  if (state.log.some((e) => e.id === entry.id && entry.at - e.at < 600000)) return;
  state.log = [...state.log, entry].slice(-LOG_LIMIT);
  save(KEYS.log, state.log); changed('log');
}
export function settle(list) { save(KEYS.log, list); state.log = list; changed('log'); }
export function forget(what) { if (what === 'log') { state.log = []; save(KEYS.log, []); } else { state.watch = new Map(); save(KEYS.watch, []); save(KEYS.meta, {}); } changed(what); }

const tasks = new Map();
/** Register repeating work. `gap()` returns milliseconds until the next run, or null to stay idle. */
export function every(name, run, gap) { tasks.set(name, { run, gap, last: 0, busy: false }); }
/** Run a task again now. If it is already running it runs once more after, unless `join` says the current run is good enough. */
export function due(name, { join = false } = {}) { const t = tasks.get(name); if (t && !(join && t.busy)) t.last = 0; tick(); }
export async function tick(now = Date.now()) {
  if (document.hidden || !state.online) return;
  for (const task of tasks.values()) {
    const gap = task.gap();
    if (task.busy || gap === null || (task.last && (!state.settings.auto || now - task.last < gap))) continue;
    task.busy = true; task.last = now;
    Promise.resolve(task.run()).catch(() => {}).finally(() => { task.busy = false; });
  }
}
export function start() {
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => tick());
  for (const type of ['online', 'offline']) addEventListener(type, () => { state.online = type === 'online'; changed('online'); tick(); });
}
