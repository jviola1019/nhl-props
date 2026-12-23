import { h, update } from './ui/dom.js';
import { ago } from './engine/time.js';
import { begin, details, logRow, rows, show, slate, view } from './board.js';
import { changed, due, forget, onChange, setting, start, state, tick, toggleWatch, WATCH_LIMIT } from './store.js';
import { validDay } from './engine/time.js';
import { fullCrests } from './ui/parts.js';
import overview from './views/overview.js';
import props, { hold, toggleFilters, toggleRow } from './views/props.js';
import games from './views/games.js';
import players from './views/players.js';
import markets from './views/markets.js';
import lab from './views/lab.js';
import watch, { csv, settleLog } from './views/watch.js';
import settings from './views/settings.js';

const VIEWS = { '': overview, props, games, players, markets, lab, watchlist: watch, settings }, root = document.getElementById('view'), say = document.getElementById('say');
const more = { title: () => 'More', prices: false, draw: () => [h('h1', { tabindex: '-1' }, 'More'), h('ul', { class: 'menu sheet' }, [['markets', 'Markets'], ['lab', 'Model lab'], ['watchlist', 'Watchlist'], ['settings', 'Settings and data']].map(([id, text]) => h('li', {}, h('a', { href: `#/${id}` }, text))))] };
VIEWS.more = more;
let route = { name: '', params: {}, view: overview };

function read() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?'), [name = '', id = ''] = path.split('/'), params = Object.fromEntries(new URLSearchParams(query));
  if (id) try { params.id = decodeURIComponent(id); } catch { params.id = id; }
  const known = Object.hasOwn(VIEWS, name);
  return { name: known ? name : '', params, view: known ? VIEWS[name] : overview };
}
/** Change the address without adding history for every keystroke. */
const DATED = ['', 'props', 'games', 'markets'], dated = () => (view.when !== 'next' && view.when && DATED.includes(route.name) && !route.params.id ? { when: view.when } : {});
function go(change, { replace = true } = {}) {
  const params = new URLSearchParams(Object.entries({ ...dated(), ...route.params, ...change }).filter(([k, v]) => k !== 'id' && v !== '' && v !== null && v !== undefined && v !== false)), url = `#/${route.name}${route.params.id ? `/${encodeURIComponent(route.params.id)}` : ''}${params.size ? `?${params}` : ''}`;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  arrive(false);
}
function arrive(moved = true) {
  const last = route;
  route = read();
  view.needsPrices = Boolean(route.view.prices); view.game = null; view.wanted = new Set();
  const when = route.params.when || (moved && last.name !== route.name ? view.when : 'next');
  if (when !== view.when) show(when);
  if (moved && !route.params.when && dated().when) { const q = new URLSearchParams({ ...route.params, ...dated() }); history.replaceState(null, '', `#/${route.name}?${q}`); route.params.when = view.when; }      // the address always names the day on screen
  route.view.enter?.(route.params);
  draw();
  if (moved) { hold(false); scrollTo(0, 0); root.querySelector('h1')?.focus({ preventScroll: true }); }
  tick();
}
function draw() {
  try { update(root, route.view.draw(route.params)); }
  catch (error) { console.error(error); update(root, h('div', { class: 'empty' }, h('h1', { tabindex: '-1' }, 'This page hit a problem'), h('p', {}, 'Reload to try again. Your saved props are safe.'))); }
  document.title = `${route.view.title(route.params)} | Icewire`;
  for (const a of document.querySelectorAll('[data-nav]')) { const on = a.dataset.nav === route.name || (a.dataset.nav === 'more' && ['markets', 'lab', 'watchlist', 'settings'].includes(route.name)); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  document.getElementById('offline').hidden = state.online;
  document.documentElement.dataset.theme = state.settings.theme;
}
const announce = (text) => { say.textContent = ''; requestAnimationFrame(() => { say.textContent = text; }); };
const find = (id) => rows([...state.games.values()]).rows.find((r) => r.id === id);

const ACTIONS = {
  when: (id) => { view.when = ''; go({ when: id === 'next' ? '' : id, game: '' }); }, sort: (id) => { const same = route.params.sort === id, first = id === 'name' ? 'asc' : 'desc'; go({ sort: id, dir: same && (route.params.dir || first) === first ? (first === 'asc' ? 'desc' : 'asc') : '' }); }, more: (n) => go({ n }), clear: () => { const kept = new URLSearchParams({ ...dated(), ...(route.params.tab ? { tab: route.params.tab } : {}) }).toString(); history.replaceState(null, '', `#/${route.name}${route.params.id ? `/${route.params.id}` : ''}${kept ? `?${kept}` : ''}`); arrive(false); for (const input of root.querySelectorAll('input[type=search]')) input.value = ''; },
  resort: () => { hold(false); draw(); }, open: (id) => { toggleRow(id); draw(); }, filters: () => { toggleFilters(); draw(); }, refresh: () => { for (const name of ['slate', 'injuries', 'listings', 'model']) due(name, { join: true }); announce('Refreshing.'); },
  watch: (id) => { const row = find(id), done = toggleWatch(id, row ? details(row) : null); if (done === 'full') announce(`The watchlist holds ${WATCH_LIMIT} props. Remove one first.`); else { if (done === 'added' && row) logRow(row, 'saved'); announce(done === 'added' ? 'Saved to your watchlist.' : 'Removed from your watchlist.'); } },
  unwatch: (id) => { toggleWatch(id); announce('Removed from your watchlist.'); }, forget: (what) => { if (confirm(what === 'log' ? 'Delete every recorded price from this browser?' : 'Delete every saved prop from this browser?')) { forget(what); announce('Deleted.'); } },
  export: () => { const url = URL.createObjectURL(new Blob([csv(state.log)], { type: 'text/csv' })), a = h('a', { href: url, download: 'icewire-forward-test.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && ACTIONS[b.dataset.act]) ACTIONS[b.dataset.act](b.dataset.arg); });
let typing;
document.addEventListener('input', (e) => {
  const el = e.target, value = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value;
  if (el.dataset.setting) setting(el.dataset.setting, value === 'true' ? true : value === 'false' ? false : /^\d+$/.test(value) ? Number(value) : value);
  else if (el.dataset.column) setting('columns', el.checked ? [...new Set([...state.settings.columns, el.dataset.column])] : state.settings.columns.filter((c) => c !== el.dataset.column));
  else if (el.dataset.set === 'when') { if (validDay(value)) ACTIONS.when(value); }
  else if (el.dataset.set) { clearTimeout(typing); const apply = () => { const reset = { [el.dataset.set]: value, n: '' }; if (route.name === 'players' && route.params.id && ['opp', 'at', 'rest'].includes(el.dataset.set)) { const [opp, at, rest] = [...root.querySelectorAll('[data-set=opp],[data-set=at],[data-set=rest]')].map((s) => s.value); Object.assign(reset, { opp, at, rest, game: '' }); } go(reset); }; if (el.type === 'search') typing = setTimeout(apply, 140); else apply(); }
});
document.addEventListener('submit', (e) => e.preventDefault());
document.addEventListener('error', (e) => { if (e.target.src?.includes('/combiner/')) { fullCrests(); changed('crests'); } }, true);
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); root.focus(); });

// Rows stay put while the table is in use.
const inTable = (node) => Boolean(node?.closest?.('.board'));
root.addEventListener('pointerover', (e) => hold(inTable(e.target)));
root.addEventListener('pointerleave', () => hold(inTable(document.activeElement)));
root.addEventListener('focusin', (e) => hold(inTable(e.target)));

// One tooltip for every chart mark and price strip.
const tip = document.getElementById('tip');
function point(e) {
  const mark = e.target.closest?.('[data-tip]');
  tip.hidden = !mark; if (!mark) return;
  tip.textContent = mark.dataset.tip;
  const width = tip.offsetWidth, x = Math.min(innerWidth - width - 8, Math.max(8, e.clientX - width / 2)), y = e.clientY - tip.offsetHeight - 14;
  tip.style.transform = `translate(${x}px, ${y < 8 ? e.clientY + 18 : y}px)`;
}
document.addEventListener('pointermove', point, { passive: true }); document.addEventListener('pointerdown', point, { passive: true });
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true }); addEventListener('keydown', (e) => { if (e.key === 'Escape') tip.hidden = true; });

setInterval(() => { if (document.hidden) return; for (const el of root.querySelectorAll('.age')) if (el.dataset.stamp) { const text = el.dataset.prefix + ago(Date.now() - Number(el.dataset.stamp)); if (el.textContent !== text) el.textContent = text; } }, 1000);
setInterval(() => { if (!document.hidden) changed('clock'); }, 15000);          // re-check ages and start times
setInterval(() => { if (!document.hidden && state.log.some((e) => e.result === null)) settleLog(); }, 600000);
onChange(() => draw());
let resized; addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => changed('size'), 150); });

// Old addresses keep working.
const past = new URLSearchParams(location.search);
if (!location.hash && (past.has('slate') || past.has('window'))) { const when = past.get('window') === '24h' ? '24h' : past.get('slate'); if (when === '24h' || validDay(when)) history.replaceState(null, '', `${location.pathname}#/?when=${when}`); }
addEventListener('hashchange', () => arrive());
document.documentElement.dataset.theme = state.settings.theme;
arrive(false); begin(); start(); tick();
export { slate };
