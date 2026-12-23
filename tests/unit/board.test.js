// The parts between the engine and the page: matching, checks, ordering, saved data and the refresh loop.
import test from 'node:test';
import assert from 'node:assert/strict';

const disk = new Map([['icewire-watch-v1', '["old-id-Yes", 7, "older-id-No"]'], ['icewire-settings-v2', '{"odds":"decimal"}'], ['icewire-log-v1', 'not json']]);
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { if (disk.full) throw new Error('full'); disk.set(k, v); } };
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0); globalThis.document = { hidden: false, addEventListener() {} }; globalThis.addEventListener = () => {};
const { directory, codeOf, cleanName } = await import('../../assets/js/engine/names.js'), { assess, quoteState } = await import('../../assets/js/engine/decision.js');
const store = await import('../../assets/js/store.js'), { filtered, ordered } = await import('../../assets/js/views/props.js'), { csv, summaryOf } = await import('../../assets/js/views/watch.js');
const board = await import('../../assets/js/board.js');

test('Saved data from the old version loads, and damaged data falls back safely', () => {
  assert.deepEqual([...store.state.watch.keys()], ['old-id-Yes', 'older-id-No']); assert.equal(store.state.settings.odds, 'decimal'); assert.equal(store.state.settings.contracts, 100); assert.deepEqual(store.state.log, []);
});
test('The watchlist toggles, keeps its limit, and reports storage that is full', () => {
  assert.equal(store.toggleWatch('a', { name: 'x' }), 'added'); assert.equal(JSON.parse(disk.get('icewire-watch-meta-v2')).a.name, 'x'); assert.equal(store.toggleWatch('a'), 'removed');
  for (let i = 0; store.state.watch.size < store.WATCH_LIMIT; i++) store.toggleWatch(`f${i}`, null); assert.equal(store.toggleWatch('one-more', null), 'full'); assert.ok(!store.state.watch.has('one-more'));
  disk.full = true; store.toggleWatch('f0'); assert.equal(store.state.storage, false); disk.full = false; store.toggleWatch('f1'); assert.equal(store.state.storage, true);
});
test('The forward test records a prop once per ten minutes and stays bounded', () => {
  store.record({ id: 'p', at: 0 }); store.record({ id: 'p', at: 599999 }); assert.equal(store.state.log.length, 1); store.record({ id: 'p', at: 600000 }); assert.equal(store.state.log.length, 2);
  for (let i = 0; i < store.LOG_LIMIT + 5; i++) store.record({ id: `q${i}`, at: i }); assert.equal(store.state.log.length, store.LOG_LIMIT);
});
test('Repeating work never overlaps itself, waits its gap and survives errors', async () => {
  let runs = 0, finish; store.every('slow', () => { runs++; return new Promise((r) => { finish = r; }); }, () => 1000);
  store.tick(10000); store.tick(20000); assert.equal(runs, 1, 'still busy'); finish(); await new Promise((r) => setTimeout(r)); store.tick(10500); assert.equal(runs, 1, 'too soon'); store.tick(11000); assert.equal(runs, 2);
  finish(); let fails = 0; store.every('slow', () => { fails++; return Promise.reject(new Error('x')); }, () => 1000); store.tick(30000); await new Promise((r) => setTimeout(r)); store.tick(40000); assert.equal(fails, 2);
  document.hidden = true; store.tick(90000); document.hidden = false; assert.equal(fails, 2, 'hidden pages rest'); store.every('slow', () => { fails++; }, () => null); store.tick(99000); assert.equal(fails, 2);
});
test('Repeat refresh clicks share one run, while new needs cause one more', async () => {
  let joined = 0, end; store.every('shared', () => { joined++; return new Promise((r) => { end = r; }); }, () => 1e9); store.due('shared', { join: true }); store.due('shared', { join: true }); end(); await new Promise((r) => setTimeout(r)); store.tick(); assert.equal(joined, 1, 'repeat clicks share one run');
  store.due('shared'); store.due('shared'); end(); await new Promise((r) => setTimeout(r)); store.tick(); assert.equal(joined, 3, 'new needs during a run cause one more'); store.every('shared', () => {}, () => null);
});
test('Names: accents, clubs, trades and shared names', () => {
  const list = directory([{ id: 1, name: 'Tim Stützle', team: 'OTT', pos: 'C' }, { id: 2, name: 'Sam Example', team: 'VAN', pos: 'C' }, { id: 3, name: 'Sam Example', team: 'VAN', pos: 'D' }, { id: 4, name: 'Only One', team: 'SEA', pos: 'L' }]), find = (...a) => list.find(...a);
  assert.equal(cleanName('Gabriel Landeskøg'), 'gabriellandeskog'); assert.equal(find('Tim Stutzle', 'OTT').player.id, 1);
  assert.equal(find('Sam Example', 'VAN').problem, 'ambiguous', 'two players share this name'); assert.equal(find('Sam Example', 'VAN', 'D').player.id, 3);
  const moved = find('Only One', 'PIT'); assert.equal(moved.player.id, 4); assert.equal(moved.moved, true); assert.equal(find('Sam Example', 'PIT').problem, 'unknown', 'an ambiguous trade is refused'); assert.equal(codeOf('Montréal Canadiens'), 'MTL');
});
test('Prices past 95 cents, live prices and unknown lineups never clear', () => {
  const quote = { ask: 0.42, size: 500, fee: 0.05, readAt: 0, confirmed: true, status: 'open' }, base = { forecast: { p: 0.5, low: 0.46, high: 0.54 }, quote, other: 0.6, contracts: 100, state: 'FRESH', facts: { live: false, open: true, healthy: true, dress: 0.95, tested: true } };
  assert.equal(assess(base).status, 'clears'); assert.ok(assess({ ...base, facts: { ...base.facts, live: true } }).failed.includes('pregame'));
  const cheap = assess({ ...base, forecast: { p: 0.06, low: 0.055, high: 0.065 }, quote: { ...quote, ask: 0.04 }, other: 0.97 }); assert.notEqual(cheap.status, 'clears'); assert.ok(cheap.failed.includes('range'));
  assert.notEqual(quoteState({ ...quote, readAt: 1e9 }, 1000), 'FRESH', 'a price from the future is not fresh');
});
test('Sorting: blanks last both ways, ties broken the same way every time', () => {
  const row = (id, name, ev, p, more = {}) => ({ id, side: 'Yes', event: 'p1', stat: 'points', need: 1, offer: ev === null ? null : {}, player: { name, team: 'TBL', pos: 'C' }, game: { id: '1' }, look: {}, verdict: { p, ev, lowEv: ev, status: 'x', checks: {} }, ...more });
  const list = [row('1', 'B', null, 0.9), row('2', 'A', 0.1, 0.5), row('3', 'C', 0.1, 0.5), row('4', 'D', -0.2, 0.4), row('5', 'E', null, 0.95)], ids = (l) => l.map((r) => r.id).join('');
  assert.equal(ids(ordered(list, 'ev', 'desc')), '23451'); assert.equal(ids(ordered(list, 'ev', 'asc')), '42351'); assert.equal(ids(ordered([...list].reverse(), 'ev', 'desc')), '23451'); assert.equal(ids(ordered(list, 'name', 'asc')), '21345'); assert.equal(ids(ordered(list, 'nonsense', 'desc')).slice(-2), '51');
  assert.equal(filtered([row('6', 'F', null, 0.2, { side: 'No' }), ...list], {}).length, 5, 'unpriced props show one side'); assert.equal(filtered(list, { stat: 'goals' }).length, 0);
});
test('Settled results count each prop once, from its first price, and export safely', () => {
  const e = (id, at, cost, result, more = {}) => ({ id, at, start: 0, why: 'saved', name: '=cmd()', team: 'TBL', match: 'a, "b"', side: 'Yes', need: 1, stat: 'points', ask: cost, cost, p: 0.5, low: 0.4, status: 'clears', live: false, through: '', version: '', result, ...more });
  const s = summaryOf([e('a', 1, 0.4, 'won'), e('a', 2, 0.7, 'won'), e('b', 3, 0.5, 'lost'), e('c', 4, 0.5, 'none'), e('d', 5, 0.5, null)]); assert.equal(s.n, 2); assert.equal(s.paid, 0.45); assert.equal(s.hit, 0.5); assert.ok(Math.abs(s.profit - 0.05) < 1e-12); assert.equal(summaryOf([]), null);
  const text = csv([e('a', 1, 0.4, 'won')]); assert.ok(text.includes("'=cmd()"), 'spreadsheet formulas are defused'); assert.ok(text.includes('"a, ""b"""')); assert.ok(csv([e('a', 1, 0.4, 'won', { name: '-1+HYPERLINK(1)' })]).includes("'-1+HYPER")); assert.ok(csv([e('a', 1, 0.4, 'won', { low: -0.5 })]).includes(',-0.5,'), 'numbers stay numbers');
});
test('Rolling 24 hours holds both edges out, and prop names read naturally', () => {
  assert.equal(board.propName({ side: 'Yes', need: 2, stat: 'goals' }), '2+ goals'); assert.equal(board.propName({ side: 'No', need: 1, stat: 'goals' }), '0 goals'); assert.equal(board.propName({ side: 'No', need: 3, stat: 'points' }), 'Under 3 points');
});
