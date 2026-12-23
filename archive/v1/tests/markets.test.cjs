const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function runtime(globals = {}) {
  const context = vm.createContext(globals);
  for (const name of ['hockey', 'exchange', 'form']) {
    const file = path.join(__dirname, '..', 'assets', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }
  return context;
}

const contract = { slug: 'sample-contract', limit: 1, market: 'Goals' };
function snapshot(overrides = {}) {
  const level = (p) => ({ px: { value: p, currency: 'USD' }, qty: 20 });
  return { marketData: {
    marketSlug: contract.slug, state: 'MARKET_STATE_OPEN',
    transactTime: new Date(Date.now() - 3000).toISOString(),
    offers: [level(0.2)], bids: [level(100 / 540)], ...overrides
  }};
}

test('freshness accepts 59,999 ms and rejects expired, missing and future timestamps', () => {
  const { fresh } = runtime();
  assert.equal(fresh(1, 60000), true);
  for (const stamp of [0, NaN, 60001]) assert.equal(fresh(stamp, 60000), false);
});

test('paired or one-sided order books use executable prices and preserve watch IDs', () => {
  const { parseDepth } = runtime();
  const rows = parseDepth(snapshot(), contract);
  assert.equal(rows[0].american, 400);
  assert.equal(rows[1].american, -440);
  assert.equal(rows[1].id, contract.slug + '-No');
  assert.equal(parseDepth(snapshot({ bids: [] }), contract).length, 1);
  assert.equal(parseDepth(snapshot({ offers: [] }), contract)[0].side, 'No');
});

test('expired, crossed, mismatched and closed order books yield no price', () => {
  const { parseDepth } = runtime();
  for (const override of [{ transactTime: 'invalid' }, { transactTime: '2020-01-01' },
    { marketSlug: 'wrong' }, { state: 'CLOSED' },
    { bids: [{ px: { currency: 'USD', value: 0.5 }, qty: 4 }] }]) {
    assert.equal(parseDepth(snapshot(override), contract).length, 0);
  }
});

const game = { espn: 'current', start: Date.parse('2026-12-11T23:00Z') };
function logFixture() {
  const events = {}, rows = [];
  const add = (id, day, goals, ice = '16:00') => {
    events[id] = { leagueAbbreviation: 'NHL', gameResult: 'W', gameDate: day, opponent: { abbreviation: 'SJ' } };
    rows.push({ eventId: id, stats: [goals, '', '1', ice] });
  };
  add('first', '2026-12-01', '0'); add('second', '2026-12-03', '2');
  add('current', '2026-12-11', '6'); add('future', '2026-12-12', '9');
  add('scratch', '2026-12-02', '0', '0:00');
  return { names: ['goals', 'assists', 'points', 'timeOnIcePerGame'], events,
    seasonTypes: [{displayName: 'Regular Season', categories: [{events: rows}, {events: rows}]}] };
}

test('player research excludes current games, future games, scratches and duplicates', () => {
  const { priorAppearances, formSample } = runtime();
  const rows = priorAppearances(logFixture(), game);
  assert.deepEqual(Array.from(rows, r => r.goals), [2, 0]);
  assert.equal(formSample(rows, 'goals', 1).hits, 1);
  assert.equal(formSample(rows, 'goals', 1).observed, 2);
  assert.equal(formSample(rows, 'assists', 1).observed, 0);
  assert.equal(formSample([...rows, ...rows, ...rows, ...rows, ...rows, ...rows], 'points', 1).observed, 10);
});

test('scoring and form requests share one fetch for the same athlete and game', async () => {
  let requests = 0;
  const { getHistory } = runtime({ fetchJSON: async () => { requests++; return logFixture(); } });
  const pair = await Promise.all([getHistory({ id: '7' }, game), getHistory({ id: '7' }, game)]);
  assert.equal(requests, 1);
  assert.strictEqual(pair[0], pair[1]);
  assert.equal(pair[0].games, 2);
  assert.equal(pair[0].goals, 2);
  await getHistory({ id: '7' }, game);
  assert.equal(requests, 1);
});

test('an available book appears before a slow sibling settles, and a failed sibling is removed', async () => {
  let release;
  const slow = new Promise((_, reject) => { release = () => reject(new Error('unavailable')); });
  const fast = { ...contract, slug: 'fast', player: 'First' };
  const other = { ...contract, slug: 'slow', player: 'Second' };
  const game = { id: 'fixture', espn: 'fixture', start: Date.now(), away: { abbr: 'LA' }, home: { abbr: 'SJ' } };
  const context = runtime({
    game, fast, other, active: () => game, best: g => g, state: () => 'pre',
    requestAnimationFrame: cb => setTimeout(cb, 0), cancelAnimationFrame: clearTimeout,
    renderTable() {}, renderPick() {}, armExpiry() {}, statsCache: new Map(),
    fetchJSON: url => url.endsWith('slow/book') ? slow : Promise.resolve(snapshot({ marketSlug: 'fast' }))
  });
  vm.runInContext("exchanges.set(game.id,{catalogAt:Date.now(),checked:0,contracts:[fast,other],rows:[{...other,market:'Goals',side:'Yes'}]})", context);
  const updating = context.loadExchange(game);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm.runInContext("exchanges.get(game.id).rows.filter(r=>r.slug==='fast').length", context), 2);
  assert.equal(vm.runInContext("exchanges.get(game.id).pending", context), true);
  release();
  await updating;
  assert.equal(vm.runInContext("exchanges.get(game.id).rows.some(r=>r.slug==='slow')", context), false);
});
