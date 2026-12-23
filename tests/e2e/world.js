// A pretend evening of hockey. Clubs, schedules and reply shapes are real; every player, score, injury and price is invented.
// Nothing here is loaded by the app: the browser's requests are intercepted and answered from this object.
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLUBS } from '../../assets/js/engine/names.js';
import { EVENTS, forecast, probability } from '../../assets/js/engine/model.js';
import { dayKey } from '../../assets/js/engine/time.js';

export const { chromium, devices } = createRequire(import.meta.url)('playwright');
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff': 'font/woff' };

/** Serves the repository the way GitHub Pages does: text files compressed. */
export async function serve() {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
    try { const body = await readFile(join(ROOT, path)); const packed = extname(path) !== '.woff' && extname(path) !== '.png'; res.writeHead(200, { 'content-type': TYPE[extname(path)] || 'application/octet-stream', 'cache-control': 'max-age=600', ...(packed ? { 'content-encoding': 'gzip' } : {}) }); res.end(packed ? gzipSync(body) : body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

const FIRST = 'Abel Bruno Casper Dario Edvin Farley Gideon Harlan Ismo Jorn Kelvin Lorcan Milan Niklas Orson Pavlo Quill Rufus Soren Tobin Ulric Viggo Wendel Xander Yorick Zeno'.split(' ');
const LAST = 'Ashdown Birkmoor Calloway Dunmore Eastvale Fairholt Greystone Hollin Ivarsen Juniper Kestrel Lindqvale Marlowe Northcote Oakden Pemberly Quarrie Redfern Stonebrook Thistle Underhill Vantreight Westbrook Yarrow Zellman Alderton Brockway Cresswell Dovetail Elmhurst Foxley Garrick Hawthorne'.split(' ');
const model = JSON.parse(readFileSync(join(ROOT, 'data/forecast/model.json'), 'utf8'));
model.players.forEach((p, i) => { p.name = `${FIRST[i % 26]} ${LAST[Math.floor(i / 26)]}`; });
export const MODEL = model;
/** A club's skaters, best forecast first. */
export const squad = (code) => model.players.filter((p) => p.team === code && p.dress > 0.9 && p.season[0] > 25).sort((a, b) => b.season[1] + b.season[2] - a.season[1] - a.season[2]);
const ID = Object.fromEntries(Object.keys(CLUBS).map((c, i) => [c, String(100 + i)]));

export const MINUTE = 60000, HOUR = 3600000;
export const NOON = Date.parse('2026-12-26T18:00:00Z');                       // Saturday, noon Central

export function game(id, away, home, start, more = {}) {
  return { id, away, home, start: typeof start === 'number' ? start : Date.parse(start), state: 'pre', name: 'STATUS_SCHEDULED', detail: 'Scheduled', period: 0, clock: '0:00', score: [0, 0], people: null, plays: [], ...more };
}
const TYPES = { goals: 'hockey_player_goals', assists: 'hockey_player_assists', points: 'hockey_player_points' };
export const slug = (g, player, stat, line) => `${g.id}-${player.id}-${stat}-${line}`;
/** A contract. `bid` and `ask` are Yes prices. */
export const contract = (player, stat, line, bid, ask, more = {}) => ({ player, stat, line, bid, ask, size: 500, status: 'MARKET_STATUS_OPEN', ...more });

/** Prices around the model's own number, shifted by `tilt`. Used when a test needs a full board. */
export function fairBoard(g, tilt = 0.02) {
  const out = [];
  for (const [club, rival, home] of [[g.away, g.home, false], [g.home, g.away, true]]) for (const p of squad(club).slice(0, 9)) {
    const mean = forecast(model, p, { opponent: rival, home, day: dayKey(g.start), tired: false, opponentTired: false });
    for (const e of EVENTS.filter((x) => ['g1', 'a1', 'p1', 'p2'].includes(x.id))) { const mid = Math.round(100 * (probability(model, p, mean, e.stat, e.need).p + tilt)); if (mid > 3 && mid < 97) out.push(contract(p, e.stat, e.need, (mid - 1) / 100, (mid + 1) / 100)); }
  }
  return out;
}

export function world(change = {}) {
  const w = { now: NOON, games: [game('501', 'TBL', 'FLA', '2026-12-27T00:00Z'), game('502', 'TOR', 'MTL', '2026-12-27T00:00Z'), game('503', 'COL', 'DAL', '2026-12-27T02:00Z')], calendar: null, injured: [], markets: {}, down: new Set(), delay: 0, calls: {}, ...change };
  w.calendar ||= [...new Set(w.games.map((g) => dayKey(g.start)))].sort();
  return w;
}

const club = (code, side, g) => ({ homeAway: side, score: String(g.score[side === 'away' ? 0 : 1]), records: [{ type: 'total', summary: '20-12-4' }], team: { id: ID[code], abbreviation: code, displayName: CLUBS[code], shortDisplayName: CLUBS[code].split(' ').pop(), ...(g.crests ? { logo: `https://a.espncdn.com/i/teamlogos/nhl/500/scoreboard/${code.toLowerCase()}.png` } : {}) } });
const status = (g) => ({ period: g.period, displayClock: g.clock, type: { name: g.name, state: { pre: 'pre', live: 'in', final: 'post' }[g.state] || 'post', detail: g.detail, shortDetail: g.detail } });
const contest = (g) => ({ date: new Date(g.start).toISOString(), venue: { fullName: 'Sample Arena' }, competitors: [club(g.home, 'home', g), club(g.away, 'away', g)], status: status(g) });
const KEYS = ['goals', 'assists', 'shotsTotal', 'timeOnIce'];

function answer(w, url) {
  const { host, pathname, searchParams } = url, find = (id) => w.games.find((g) => g.id === id);
  if (host.endsWith('espn.com')) {
    if (pathname.endsWith('/scoreboard')) { const d = searchParams.get('dates'), day = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`; return ['slate', { leagues: [{ calendar: w.calendar.map((x) => `${x}T08:00Z`) }], events: w.games.filter((g) => dayKey(g.start) === day).map((g) => ({ id: g.id, status: status(g), competitions: [contest(g)] })) }]; }
    if (pathname.endsWith('/injuries')) { const by = Object.groupBy(w.injured, (i) => i.player.team); return ['injuries', { injuries: Object.entries(by).map(([code, list]) => ({ displayName: CLUBS[code], injuries: list.map((i) => ({ status: i.status || 'Out', athlete: { displayName: i.player.name, position: { abbreviation: i.player.pos } } })) })) }]; }
    const g = find(searchParams.get('event')); if (!g) return ['summary', null];
    const side = (code) => ({ team: { abbreviation: code }, statistics: [{ name: 'forwards', keys: KEYS, athletes: (g.people || []).filter((p) => p.team === code).map((p) => ({ athlete: { id: `e${p.player.id}`, displayName: p.player.name, position: { abbreviation: p.player.pos } }, scratched: Boolean(p.scratched), stats: p.scratched ? [] : [String(p.goals), String(p.assists), '2', '10:00'] })) }] });
    return ['summary', { header: { id: g.id, competitions: [contest(g)] }, boxscore: { players: g.people ? [side(g.away), side(g.home)] : [], teams: [g.away, g.home].map((c) => ({ team: { abbreviation: c }, statistics: g.people ? [{ name: 'shotsTotal', displayValue: '20' }, { name: 'hits', displayValue: '15' }] : [] })) },
      plays: g.plays.map((p, i) => ({ id: String(i), period: { number: p.period }, clock: { displayValue: p.clock }, team: { id: ID[p.club] }, type: { text: p.goal ? 'Goal' : 'Shot' }, text: p.text || '', awayScore: p.score?.[0] ?? 0, homeScore: p.score?.[1] ?? 0 })) }];
  }
  if (host === 'gateway.polymarket.us') {
    const event = /\/events\/slug\/nhl-([a-z]+)-([a-z]+)-(.+)$/.exec(pathname), px = (v, qty) => ({ px: { value: v.toFixed(2), currency: 'USD' }, qty: String(qty) });
    if (event) {
      const g = w.games.find((x) => x.away.toLowerCase() === event[1] && x.home.toLowerCase() === event[2] && dayKey(x.start) === event[3]), list = g && w.markets[g.id];
      if (!list) return ['listing', null];
      return ['listing', { event: { slug: `nhl-${event[1]}-${event[2]}-${event[3]}`, active: true, startTime: new Date(g.start).toISOString(), teams: [g.away, g.home].map((c, i) => ({ id: i + 1, abbreviation: c.toLowerCase(), safeName: CLUBS[c] })),
        markets: list.map((c) => ({ slug: slug(g, c.player, c.stat, c.line), active: true, closed: false, status: c.status, sportsMarketType: TYPES[c.stat], line: c.line, feeCoefficient: 0.1, metadata: { teamId: (c.team || c.player.team) === g.away ? 1 : 2, playerName: c.name || c.player.name },
          bestBidQuote: { value: c.bid.toFixed(2) }, bestAskQuote: { value: c.ask.toFixed(2) }, marketSides: [{ long: true, tradable: true, description: 'Yes' }, { long: false, tradable: true, description: 'No' }] })) } }];
    }
    const book = /\/markets\/(.+)\/book$/.exec(pathname);
    for (const [id, list] of Object.entries(w.markets)) for (const c of list) if (book && slug(find(id), c.player, c.stat, c.line) === book[1]) return ['book', { marketData: { marketSlug: book[1], state: c.status === 'MARKET_STATUS_OPEN' ? 'MARKET_STATE_OPEN' : 'MARKET_STATE_HALTED', transactTime: new Date(w.now - 5 * HOUR).toISOString(), bids: [px(c.bid, c.size)], offers: [px(c.ask, c.size)] } }];
    return ['book', null];
  }
  return ['other', null];
}

/** Answer provider requests from the pretend world. */
export const reply = (w) => async (route) => {
  const url = new URL(route.request().url()), cors = { 'access-control-allow-origin': '*' };
  if (url.host === 'a.espncdn.com') { const kind = url.pathname.startsWith('/combiner/') ? 'smallCrest' : 'fullCrest'; w.calls[kind] = (w.calls[kind] || 0) + 1; return w.down.has(kind) ? route.abort('failed') : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><circle cx="28" cy="28" r="26"/></svg>' }); }
  const [kind, body] = answer(w, url);
  w.calls[kind] = (w.calls[kind] || 0) + 1;
  try {
    if (w.held?.[kind]) await w.held[kind];
    if (w.delay) await new Promise((r) => setTimeout(r, w.delay));
    if (w.down.has(kind) || w.down.has(url.host)) return await route.abort('failed');
    if (w.down.has(`${kind}:500`)) return await route.fulfill({ status: 503, headers: cors, body: '{}' });
    if (w.down.has(`${kind}:junk`)) return await route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"hello":1}' });
    return await route.fulfill(body ? { status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) } : { status: 404, headers: cors, body: '{}' });
} catch { /* the page closed while a reply was on its way */ }
};

/** Open the app in a pretend world. Returns the page with helpers attached. */
export async function open(browser, base, w, hash = '', options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', timezoneId: 'America/Chicago', reducedMotion: 'reduce', ...options });
  if (options.storage) await context.addInitScript((entries) => { for (const [k, v] of Object.entries(entries)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, options.storage);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  await context.route((u) => !u.href.startsWith(base), reply(w));
  await context.route('**/data/forecast/model.json', (route) => (w.down.has('model') ? route.abort('failed') : route.fulfill({ contentType: 'application/json', body: JSON.stringify(model) })));
  await page.clock.install({ time: w.now });
  /** Move time forward, letting replies arrive between steps. */
  page.pass = async (ms, step = 1000) => { for (let t = 0; t < ms; t += step) { const d = Math.min(step, ms - t); w.now += d; await page.clock.runFor(d); await new Promise((r) => setTimeout(r, 4)); } await page.settle(); };
  page.settle = async () => { for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r, 25 + w.delay)); await page.clock.runFor(50); w.now += 50; } };
  page.visit = async (to) => { await page.evaluate((x) => { location.hash = x; }, to); await page.settle(); };
  await page.goto(`${base}index.html${hash}`);
  await page.waitForFunction(() => document.querySelector('.foot'));
  await page.pass(3000, 500);
  return page;
}
