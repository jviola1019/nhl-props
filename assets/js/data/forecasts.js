// Files this project publishes. Each is checked before use.
import { getJSON } from './http.js';

const BASE = new URL('../../../data/forecast/', import.meta.url);
const need = (ok, what) => { if (!ok) throw new Error(`Unexpected ${what} format`); };
const numbers = (list, n) => Array.isArray(list) && list.length === n && list.every(Number.isFinite);

export function checkModel(m) {
  need(m?.schema === 1 && Number.isFinite(Date.parse(m.made)) && /^\d{4}-\d\d-\d\d$/.test(m.through), 'forecast');
  need(numbers(m.coef?.base, 2) && numbers(m.coef?.level, 2) && Object.keys(m.clubs || {}).length === 32, 'forecast');
  need(m.live?.share?.length === m.live?.clock?.length && ['g', 'a', 'pts'].every((k) => numbers(m.error?.[k], 3)), 'forecast');
  need(m.players?.length > 500 && m.players.every((p) => p.id && p.name && m.clubs[p.team] && numbers(p.g, m.groups.length) && numbers(p.a, m.groups.length) && numbers(p.v1, 8) && Number.isFinite(p.ice)), 'forecast');
  return m;
}
const file = (name, from, validate = (x) => x) => getJSON(new URL(name, BASE).href, { from, validate });
export const model = () => file('model.json', 'Player forecasts', checkModel);
export const validation = () => file('validation.json', 'Validation results', (v) => { need(v?.schema === 1 && v.holdout, 'validation'); return v; });
export const ledger = () => file('ledger.json', 'Forward test', (v) => { need(Array.isArray(v?.entries), 'forward test'); return v; });
export const logs = (club) => file(`logs/${club}.json`, 'Game logs', (v) => { need(v && typeof v === 'object' && !Array.isArray(v), 'game log'); return v; });
