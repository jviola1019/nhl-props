// Joins schedule, forecasts, injuries, listings and prices into rows that every view shares.
import { addDays, dayKey, inNext24, rollingDays, validDay } from './engine/time.js';
import { directory, CLUBS, codeOf } from './engine/names.js';
import { EVENTS, forecast, probability, shareLeft, TESTED } from './engine/model.js';
import { assess, opposite, quoteState } from './engine/decision.js';
import { fromPlayer } from './engine/original.js';
import * as schedule from './data/schedule.js';
import * as market from './data/market.js';
import * as files from './data/forecasts.js';
import { pool } from './data/http.js';
import { changed, due, every, record, state, renameWatch, settled } from './store.js';

const MINUTE = 60000;
export const view = { when: 'next', game: null, wanted: new Set(), needsPrices: true };
let people = null, hurt = new Map();

// ---- slate -----------------------------------------------------------------
async function loadDay(day) {
  const entry = state.days.get(day) || { games: [], readAt: 0, error: '' };
  try {
    const { games, days } = await schedule.slate(day);
    state.days.set(day, { games: games.filter((g) => g.day === day), readAt: Date.now(), error: '' });
    if (days.length) state.calendar = days;
    for (const g of games) state.games.set(g.id, g);
  } catch (error) { state.days.set(day, { ...entry, error: error.message }); }
  changed('slate');
}
const active = (g) => g.state === 'pre' || g.state === 'live';

/** Which league days a choice covers, falling forward to the next day with games. */
export function slate(now = Date.now(), when = view.when) {
  const today = dayKey(now), upcoming = state.calendar.filter((d) => d > today);
  const pick = (days, keep = () => true) => ({ days, games: days.flatMap((d) => state.days.get(d)?.games || []).filter(keep).sort((a, b) => a.start - b.start) });
  if (when === '24h') return { when, ...pick(rollingDays(now), (g) => inNext24(g.start, now) || g.state === 'live') };
  if (when === 'today') return { when, ...pick([today]) };
  if (when === 'tomorrow') return { when, ...pick([addDays(today, 1)]) };
  if (validDay(when)) return { when, ...pick([when]) };
  const yesterday = pick([addDays(today, -1)], (g) => g.state === 'live'), now_ = pick([today]);
  if (yesterday.games.length || now_.games.some(active)) return { when: 'next', days: [today], games: [...yesterday.games, ...now_.games] };
  const next = upcoming[0];
  return { when: 'next', ...pick(next ? [next] : [today]), skipped: next && now_.days[0] !== next ? today : null };
}
async function refreshSlate() {
  const now = Date.now(), today = dayKey(now);
  const first = new Set([addDays(today, -1), today, addDays(today, 1), ...slate(now).days]);
  await pool(first, 3, loadDay);
  const more = slate(now).days.flatMap((d) => [d, addDays(d, -1)]).filter((d) => !first.has(d) && d > today);
  await pool(new Set(more), 3, loadDay);
  prune(now);
  changed('slate');
  if (slate(now).games.some((g) => active(g) && !state.listings.has(g.id))) due('listings');      // routine score updates do not reload listings
}
function prune(now) { for (const [id, book] of state.books) if (now - book.yes.readAt > 30 * MINUTE) state.books.delete(id); }

export async function show(when) { view.when = when; changed('slate'); const missing = slate().days.filter((d) => !state.days.get(d)?.readAt); if (missing.length) await refreshSlate(); else due('listings'); }

/** A club's next scheduled game. Looks up to six game days ahead, one request at a time. */
export function nextGame(code, now = Date.now()) {
  const today = dayKey(now), days = [today, ...state.calendar.filter((d) => d > today)].slice(0, 7);
  for (const day of days) {
    const game = state.days.get(day)?.games.find((g) => g.state === 'pre' && (g.home.code === code || g.away.code === code));
    if (game) return game;
    if (!state.days.has(day)) { state.days.set(day, { games: [], readAt: 0, error: '' }); loadDay(day); return undefined; }
    if (!state.days.get(day).readAt && !state.days.get(day).error) return undefined;      // still loading
  }
  return null;
}

// ---- people ----------------------------------------------------------------
function matchInjuries() {
  hurt = new Map(); let missed = 0;
  if (people) for (const row of state.injuries.rows) {
    if (row.pos === 'G') continue;
    const found = findPlayer(row.name, codeOf(row.club), row.pos);
    if (found.player) hurt.set(found.player.id, row); else missed++;
  }
  state.injuries.matched = hurt.size; state.injuries.missed = missed;
}
export const injuryOf = (player) => hurt.get(player.id) || null;
/** Find a player at a club. A player the forecast file still has elsewhere is moved to the club that now lists them. */
export function findPlayer(name, team, pos) {
  if (!people) return { problem: 'unknown' };
  const found = people.find(name, team, pos);
  if (found.moved) { Object.assign(found.player, { from: found.player.from || found.player.team, team }); people = directory(state.model.players); }
  return found;
}
/** The same match without moving anyone. For finished games, whose clubs may be out of date. */
export const lookup = (name, team, pos) => people?.find(name, team, pos) || { problem: 'unknown' };
export const playerById = (id) => state.model?.players.find((p) => p.id === Number(id)) || null;

function playedOn(code, day) {
  if (state.model.clubs[code]?.last === day) return true;
  return (state.days.get(day)?.games || []).some((g) => g.state !== 'halted' && (g.home.code === code || g.away.code === code));
}
/** What the forecast needs to know about a scheduled game. Every page uses this, so a player has one forecast per game. */
export function conditions(player, game) {
  const home = game.home.code === player.team, opponent = home ? game.away.code : game.home.code, before = addDays(game.day, -1);
  return { opponent, home: home && !game.neutral, day: game.day, tired: playedOn(player.team, before), opponentTired: playedOn(opponent, before) };
}
/** Forecast for a player in a scheduled game, plus live facts when the game is under way. */
export function outlook(player, game) {
  const home = game.home.code === player.team, rival = home ? game.away.code : game.home.code, match = game.state === 'live' ? findPlayer : lookup;
  const mean = forecast(state.model, player, conditions(player, game));
  const out = { mean, home, rival, dress: hurt.has(player.id) ? 0 : player.dress, confirmed: false, box: null, live: null };
  const summary = state.summaries.get(game.id);
  if (summary && game.state !== 'pre') {
    const box = summary.people.find((p) => !p.goalie && p.team === player.team && match(p.name, p.team, p.pos).player?.id === player.id) || null;
    if (summary.people.length) { out.confirmed = true; out.dress = box?.dressed ? 1 : 0; }
    out.box = box;
    const clock = schedule.progress(game);
    if (clock && box?.dressed && box.goals !== null && box.assists !== null) out.live = { left: shareLeft(state.model.live, clock.elapsed, (home ? 1 : -1) * (game.home.score - game.away.score), clock.overtime), goals: box.goals, assists: box.assists, points: box.points };
  }
  return out;
}

// ---- rows ------------------------------------------------------------------
const word = { goals: 'goal', assists: 'assist', points: 'point' };
export const propName = (row) => (row.side === 'Yes' ? `${row.need}+ ${row.stat}` : row.need === 1 ? `0 ${row.stat}` : `Under ${row.need} ${row.stat}`);
export const statWord = (stat, n) => (n === 1 ? word[stat] : stat);
export const matchup = (g) => `${g.away.code} at ${g.home.code}`;

function quoteFor(contract, side) {
  const confirmed = state.books.get(contract.slug)?.[side], listed = contract[side];
  if (confirmed && listed.status === 'suspended' && listed.readAt > confirmed.readAt) return listed;      // the newer word is "suspended"
  return confirmed && confirmed.readAt >= listed.readAt - 2 * MINUTE ? confirmed : listed;
}
/** Two rows (Yes and No) for every player, stat and line in the given games. */
export function rows(games, now = Date.now()) {
  if (!state.model) return { rows: [], coverage: null };
  const out = [], n = { games: games.length, open: 0, expected: 0, confirmed: 0, hurt: 0, posted: 0, unmatched: 0, listedGames: 0, priced: 0, executable: 0, clears: 0 };
  const healthKnown = state.injuries.readAt > 0 && now - state.injuries.readAt < 6 * 60 * MINUTE;
  const open = games.filter((g) => g.state !== 'final' && g.state !== 'halted'), offered = new Map();
  for (const game of open) {
    const listing = state.listings.get(game.id), offers = new Map(); offered.set(game.id, offers);
    n.open++;
    if (listing?.contracts?.length) n.listedGames++;
    for (const c of listing?.contracts || []) {
      if (c.closed) continue;
      n.posted++;
      const found = findPlayer(c.name, c.team);
      if (found.player) offers.set(`${found.player.id}/${c.stat}/${c.line}`, c); else n.unmatched++;
    }
  }
  // Group by club only now: matching a price list can move a traded player to a new club.
  const byClub = Map.groupBy ? Map.groupBy(state.model.players, (p) => p.team) : state.model.players.reduce((m, p) => m.set(p.team, [...(m.get(p.team) || []), p]), new Map());
  for (const game of open) {
    const offers = offered.get(game.id);
    const clock = game.state === 'live' ? schedule.progress(game) : null;
    for (const player of [...(byClub.get(game.away.code) || []), ...(byClub.get(game.home.code) || [])]) {
      const look = outlook(player, game);
      const has = [...offers.keys()].some((k) => k.startsWith(`${player.id}/`));
      if (hurt.has(player.id)) n.hurt++;
      if (look.dress >= 0.5) { n.expected++; if (look.confirmed) n.confirmed++; } else if (!has) continue;
      for (const event of EVENTS) {
        const offer = offers.get(`${player.id}/${event.stat}/${event.need}`);
        if (!offer && (event.need === 3 && event.stat !== 'points')) continue;
        const progress = look.live ? { left: look.live.left, had: look.live[event.stat] } : null;
        if (game.state === 'live' && !progress) continue;
        const yes = probability(state.model, player, look.mean, event.stat, event.need, progress);
        if (yes.settled) continue;                                     // already decided, so not an opportunity
        const facts = { live: game.state === 'live', open: game.state === 'live' ? Boolean(clock) : game.start > now && !game.delayed, healthy: healthKnown && !hurt.has(player.id), dress: look.dress, tested: TESTED.has(event.id) && !(game.state === 'live' && event.stat !== 'goals') };
        let able = false;
        for (const side of ['Yes', 'No']) {
          const f = side === 'Yes' ? yes : opposite(yes), key = side.toLowerCase(), quote = offer ? quoteFor(offer, key) : null, other = offer ? quoteFor(offer, key === 'yes' ? 'no' : 'yes').ask : null;
          const status = quoteState(quote, now, { live: game.state === 'live' });
          const verdict = assess({ forecast: f, quote, other, contracts: state.settings.contracts, state: status, facts });
          if (offer && side === 'Yes') n.priced++;
          able ||= Boolean(verdict.checks.fresh && verdict.checks.size && verdict.checks.spread);
          if (verdict.status === 'clears') n.clears++;
          out.push({ id: `p:${game.id}:${player.id}:${event.id}:${side}`, listed: offer ? `${offer.slug}-${side}` : '', game, player, look, stat: event.stat, need: event.need, event: event.id, side, offer, quote, verdict, original: fromPlayer(player, event.id, key), mean: yes.mean });
        }
        if (able) n.executable++;
      }
    }
  }
  return { rows: out, coverage: n };
}
export const details = (row) => ({ name: row.player.name, player: row.player.id, team: row.player.team, game: row.game.id, match: matchup(row.game), start: row.game.start, stat: row.stat, need: row.need, side: row.side, p: row.verdict.p, cost: row.verdict.cost ?? null, savedAt: Date.now() });
export function logRow(row, why) {
  if (!(row.verdict.cost > 0)) return;
  record({ ...details(row), id: row.id, at: Date.now(), why, ask: row.verdict.ask, low: row.verdict.low, status: row.verdict.status, live: row.game.state === 'live', through: state.model.through, version: state.model.version, result: null });
}

// ---- refresh ---------------------------------------------------------------
/** Props saved by the old version used the exchange's own names. Rename them once the matching prop is on the board. */
function adopt(list) { for (const r of list) if (r.listed && state.watch.has(r.listed)) renameWatch(r.listed, r.id, details(r)); }
async function refreshListings() {
  const now = Date.now(), wanted = view.game ? [state.games.get(view.game)].filter(Boolean) : slate(now).games;
  await pool(wanted.filter(active), 3, async (game) => {
    const old = state.listings.get(game.id);
    try { state.listings.set(game.id, { ...(await market.contracts(game)), error: '' }); }
    catch (error) { state.listings.set(game.id, { contracts: old?.contracts || [], total: old?.total || 0, readAt: old?.readAt || 0, error: error.message }); }
    changed('prices');
  });
  due('books');
}
/** Confirm order books: first anything that looks worth paying for, then whatever is on screen. */
async function refreshBooks() {
  await settled();      // the page must draw first, or it cannot say which prices are on screen
  const shown = () => rows(view.game ? [state.games.get(view.game)].filter(Boolean) : slate().games).rows.filter((r) => r.offer);
  const all = shown(); adopt(all);
  // A book is worth reading when a fresh price and size are all that stand between the prop and the list.
  const close = (r) => r.verdict.lowEv > -0.05 && r.verdict.failed.every((c) => c === 'fresh' || c === 'size' || c === 'value');
  const offers = new Map(), open = new Map([...state.listings.values()].flatMap((l) => l.contracts).filter((c) => !c.closed).map((c) => [c.slug, c]));
  for (const r of all.filter(close).sort((a, b) => b.verdict.lowEv - a.verdict.lowEv).slice(0, 30)) offers.set(r.offer.slug, r.offer);
  for (const r of all) if (state.watch.has(r.id) && offers.size < 45) offers.set(r.offer.slug, r.offer);
  for (const slug of view.wanted) if (open.has(slug) && offers.size < 60) offers.set(slug, open.get(slug));
  await pool(offers.values(), 4, async (offer) => {
    try { state.books.set(offer.slug, await market.book(offer)); } catch { state.books.delete(offer.slug); }     // a failed read removes the old price
    changed('prices');
  });
  for (const row of shown()) if (row.verdict.status === 'clears') logRow(row, 'cleared');
}
export async function loadSummary(id) {
  try {
    const s = await schedule.summary(id);
    state.summaries.set(id, s);
    const known = state.games.get(id);
    if (!known || s.game.state !== 'pre') state.games.set(id, { ...(known || {}), ...s.game, away: { ...known?.away, ...s.game.away, logo: s.game.away.logo || known?.away.logo || '' }, home: { ...known?.home, ...s.game.home, logo: s.game.home.logo || known?.home.logo || '' } });
    const day = state.days.get(s.game.day);
    if (day && known) day.games = day.games.map((g) => (g.id === id ? state.games.get(id) : g));
  } catch (error) { const old = state.summaries.get(id); if (old) old.error = error.message; else state.summaries.set(id, { error: error.message, people: [], events: [], scoring: [], totals: {}, readAt: 0 }); }
  changed('summary');
}
const liveGames = () => (view.game ? [state.games.get(view.game)] : slate().games).filter((g) => g?.state === 'live');
const near = () => slate().games.some((g) => g.state === 'pre' && g.start - Date.now() < 30 * MINUTE);

export async function loadModel() {
  try { state.model = await files.model(); state.modelError = ''; people = directory(state.model.players); matchInjuries(); }
  catch (error) { state.modelError = error.message; }
  changed('model');
}
export function begin() {
  every('slate', refreshSlate, () => (liveGames().length ? 20000 : near() ? MINUTE : 5 * MINUTE));
  every('injuries', async () => {
    const known = state.injuries.readAt > 0;
    try { state.injuries = { rows: await schedule.injuries(), readAt: Date.now(), error: '' }; } catch (error) { state.injuries = { ...state.injuries, error: error.message }; }
    matchInjuries(); changed('injuries');
    if (!known && state.injuries.readAt) due('books');      // nothing could qualify before this, so no book was worth reading
  }, () => 10 * MINUTE);
  every('listings', refreshListings, () => (view.needsPrices && state.games.size && state.model ? 2 * MINUTE : null));
  every('books', refreshBooks, () => (view.needsPrices && [...state.listings.values()].some((l) => l.contracts.length) ? 30000 : null));
  every('summaries', () => pool(liveGames().map((g) => g.id), 3, loadSummary), () => (liveGames().length ? 20000 : null));
  every('model', loadModel, () => (state.model ? 60 * MINUTE : 30000));
}
export { CLUBS };
