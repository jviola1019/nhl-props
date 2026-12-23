import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseInjuries, parseSlate, parseSummary, progress } from '../../assets/js/data/schedule.js';
import { parseBook, parseEvent, slugs } from '../../assets/js/data/market.js';
import { checkModel } from '../../assets/js/data/forecasts.js';
import { getJSON, Missing, Paused, pool, provider } from '../../assets/js/data/http.js';

// Synthetic replies in each provider's shape. Clubs are real; every person and score is invented.
const team = (homeAway, id, abbreviation, displayName, score) => ({ homeAway, score, team: { id, abbreviation, displayName, shortDisplayName: displayName } });
const event = (id, change = {}, status = {}) => ({ id, status: { period: 0, displayClock: '0:00', type: { name: 'STATUS_SCHEDULED', state: 'pre', ...status.type }, ...status.rest }, competitions: [{ date: '2026-12-27T00:00Z', competitors: [team('home', '1', 'BOS', 'Boston Bruins', '0'), team('away', '11', 'NJ', 'New Jersey Devils', '0')], ...change }] });

test('Schedules parse, de-duplicate and use league days', () => {
  const s = parseSlate({ events: [event('9'), event('9'), event('8')], leagues: [{ calendar: ['2026-12-26T08:00Z', '2026-12-27T08:00Z'] }] });
  assert.equal(s.games.length, 2); assert.equal(s.games[0].day, '2026-12-26'); assert.equal(s.games[0].away.code, 'NJD');
  assert.deepEqual(s.days, ['2026-12-26', '2026-12-27']);
  assert.deepEqual(parseSlate({ events: [] }).games, []);                      // a day without games is not an error
  assert.throws(() => parseSlate({}), /schedule/); assert.throws(() => parseSlate({ events: [{ id: 1 }] }), /schedule/);
});

test('Postponed, delayed, live and final games are told apart', () => {
  const state = (name, st) => parseSlate({ events: [event('1', {}, { type: { name, state: st } })] }).games[0];
  assert.equal(state('STATUS_POSTPONED', 'post').state, 'halted'); assert.equal(state('STATUS_CANCELED', 'post').state, 'halted');
  assert.equal(state('STATUS_FINAL', 'post').state, 'final'); assert.equal(state('STATUS_IN_PROGRESS', 'in').state, 'live');
  assert.equal(state('STATUS_DELAYED', 'pre').delayed, true);
});

test('Game progress handles periods, breaks, overtime and missing clocks', () => {
  const g = (o) => ({ state: 'live', away: { score: 1 }, home: { score: 1 }, period: 2, clock: 600, paused: false, detail: '', ...o });
  assert.deepEqual(progress(g({})), { elapsed: 1800, overtime: null });
  assert.deepEqual(progress(g({ paused: true, clock: 0, detail: 'End of 2nd' })), { elapsed: 2400, overtime: null });
  assert.deepEqual(progress(g({ period: 4, clock: 120 })), { elapsed: 3600, overtime: 120 });
  assert.equal(progress(g({ period: 5, clock: 0 })), null);                    // shootout goals do not count for players
  assert.equal(progress(g({ clock: null })), null); assert.equal(progress(g({ state: 'pre' })), null);
});

test('Injury reports classify statuses and reject an empty shell', () => {
  const report = (status) => ({ injuries: [{ displayName: 'New Jersey Devils', injuries: [{ status, athlete: { displayName: 'René Sample' } }] }] });
  assert.equal(parseInjuries(report('Injured Reserve'))[0].label, 'Injured reserve'); assert.equal(parseInjuries(report('Out'))[0].label, 'Out');
  assert.equal(parseInjuries(report('Day-To-Day'))[0].label, 'Day to day'); assert.equal(parseInjuries(report('Out'))[0].key, 'newjerseydevils/renesample');
  assert.throws(() => parseInjuries({}), /injury/); assert.throws(() => parseInjuries(report('Mystery')), /injury/);
});

test('Box scores keep missing values missing and mark scratches', () => {
  const row = (id, stats, extra = {}) => ({ athlete: { id, displayName: `Sample ${id}`, ...extra }, stats });
  const s = parseSummary({ header: { id: '5', competitions: [{ ...event('5').competitions[0], status: { period: 2, displayClock: '10:00', type: { state: 'in' } } }] },
    boxscore: { players: [{ team: { abbreviation: 'NJ' }, statistics: [{ name: 'forwards', keys: ['goals', 'assists', 'timeOnIce'], athletes: [row('1', ['1', '0', '8:10']), row('2', ['', '', '']), row('3', [], { scratched: true })] }] }] },
    plays: [{ id: 'a', period: { number: 1 }, clock: { displayValue: '5:00' }, team: { id: '11' }, type: { text: 'Goal' }, text: 'Goal', awayScore: 1, homeScore: 0 }, { id: 'a' }] }, '5');
  assert.equal(s.people[0].points, 1); assert.equal(s.people[1].goals, null); assert.equal(s.people[1].points, null); assert.equal(s.people[2].dressed, false);
  assert.equal(s.scoring[0].time, 300); assert.equal(s.scoring[0].team, 'away');
  assert.throws(() => parseSummary({ header: { id: '6' } }, '5'), /box score/);
});

const game = parseSlate({ events: [event('9')] }).games[0];
const market = (o = {}) => ({ slug: 'one', active: true, closed: false, status: 'MARKET_STATUS_OPEN', sportsMarketType: 'hockey_player_goals', line: 1, feeCoefficient: 0.11, metadata: { teamId: 1, playerName: 'Sample One' }, bestBidQuote: { value: '0.30' }, bestAskQuote: { value: '0.34' },
  marketSides: [{ long: true, tradable: true, description: 'Yes' }, { long: false, tradable: true, description: 'No' }], ...o });
const listing = (o = {}, markets = [market()]) => ({ slug: slugs(game)[0], active: true, startTime: '2026-12-27T00:00Z', teams: [{ id: 1, abbreviation: 'nj', safeName: 'New Jersey Devils' }, { id: 2, abbreviation: 'bos', safeName: 'Boston Bruins' }], markets, ...o });

test('Market listings must match the game, both clubs and the start time', () => {
  assert.deepEqual(slugs(game), ['nhl-nj-bos-2026-12-26', 'nhl-njd-bos-2026-12-26']);
  const found = parseEvent(listing(), game, 5);
  assert.equal(found.contracts.length, 1); assert.equal(found.contracts[0].no.ask, 0.7); assert.equal(found.contracts[0].yes.confirmed, false);
  assert.equal(parseEvent(listing({ slug: 'nhl-nj-bos-2026-12-25' }), game, 5), null); assert.equal(parseEvent(listing({ startTime: '2026-12-28T00:00Z' }), game, 5), null);
  assert.equal(parseEvent(listing({ teams: [] }), game, 5), null);
  const odd = [market({ line: 0.5 }), market({ metadata: {} }), market({ slug: '../x' }), market({ metadata: { teamId: 99, playerName: 'Other' } }), market({ sportsMarketType: 'hockey_team_total' })];
  assert.equal(parseEvent(listing({}, odd), game, 5).contracts.length, 0);
  assert.equal(parseEvent(listing({}, [market({ status: 'MARKET_STATUS_SUSPENDED' })]), game, 5).contracts[0].yes.status, 'suspended');
  assert.throws(() => parseEvent({}, game, 5), /market/);
});

test('Order books give the best executable price on each side', () => {
  const contract = parseEvent(listing(), game, 5).contracts[0], px = (value, qty) => ({ px: { value, currency: 'USD' }, qty });
  const data = (o) => ({ marketData: { marketSlug: 'one', state: 'MARKET_STATE_OPEN', transactTime: '2026-12-01T00:00Z', bids: [px('0.28', '9'), px('0.31', '50')], offers: [px('0.40', '5'), px('0.35', '20'), px('0.33', '0.5')], ...o } });
  const b = parseBook(data(), contract, 7);
  assert.equal(b.yes.ask, 0.35); assert.equal(b.yes.size, 20); assert.equal(b.no.ask, 0.69); assert.equal(b.no.size, 50); assert.equal(b.yes.confirmed, true);
  assert.equal(parseBook(data({ offers: [] }), contract, 7).yes.ask, null);
  assert.equal(parseBook(data({ offers: [px('0.30', '5')] }), contract, 7).yes.ask, null);          // crossed book
  assert.equal(parseBook(data({ state: 'MARKET_STATE_HALTED' }), contract, 7).yes.status, 'suspended');
  assert.throws(() => parseBook(data({ marketSlug: 'two' }), contract, 7), /market/);
});

test('The published forecast file passes its contract, and damage is caught', () => {
  const text = readFileSync(new URL('../../data/forecast/model.json', import.meta.url), 'utf8');
  assert.ok(checkModel(JSON.parse(text)));
  for (const harm of [(m) => { delete m.coef; }, (m) => { m.players[3].g = [1]; }, (m) => { m.players[9].team = 'XXX'; }, (m) => { m.schema = 2; }, (m) => { m.players[0].ice = null; }]) { const m = JSON.parse(text); harm(m); assert.throws(() => checkModel(m), /forecast/); }
});

test('Requests share, retry, pause after repeated failures and recover', async () => {
  const real = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = async () => { calls++; await new Promise((r) => setTimeout(r, 5)); return { ok: true, status: 200, json: async () => ({ n: calls }) }; };
    const both = await Promise.all([getJSON('u1', { from: 'A' }), getJSON('u1', { from: 'A' })]);
    assert.equal(calls, 1); assert.deepEqual(both[0], both[1]);
    calls = 0; globalThis.fetch = async () => { calls++; if (calls < 2) throw new TypeError('x'); return { ok: true, status: 200, json: async () => 1 }; };
    assert.equal(await getJSON('u2', { from: 'B' }), 1); assert.equal(provider('B').failed, 0);
    globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
    for (let i = 0; i < 3; i++) await assert.rejects(getJSON('u3', { from: 'C', retries: 0 }));
    await assert.rejects(getJSON('u3', { from: 'C' }), Paused); assert.equal(provider('C').streak, 3); assert.equal(provider('C').error, 'Replied 503');
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => 2 });
    assert.equal(await getJSON('u3', { from: 'C', force: true }), 2); assert.equal(provider('C').streak, 0);
    globalThis.fetch = async () => ({ ok: false, status: 404 });
    await assert.rejects(getJSON('u4', { from: 'D' }), Missing); assert.equal(provider('D').failed, 0);
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ bad: 1 }) });
    await assert.rejects(getJSON('u5', { from: 'E', retries: 0, validate: () => { throw new Error('Unexpected shape'); } })); assert.equal(provider('E').error, 'Unexpected shape');
  } finally { globalThis.fetch = real; }
  let running = 0, peak = 0;
  await pool([1, 2, 3, 4, 5, 6], 2, async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 2)); running--; });
  assert.equal(peak, 2);
});
