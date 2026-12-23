import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { american, breakEvenPrice, costOf, expectedValue, fromAmerican, noVig, show, takerFee } from '../../assets/js/engine/odds.js';
import { addDays, dayKey, inNext24, rollingDays, validDay, daysBetween } from '../../assets/js/engine/time.js';
import { EVENTS, forecast, probability, shareLeft, tail } from '../../assets/js/engine/model.js';
import * as original from '../../assets/js/engine/original.js';
import { cleanName, clubCode, directory } from '../../assets/js/engine/names.js';
import { assess, opposite, quoteState } from '../../assets/js/engine/decision.js';

const close = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);
const parity = JSON.parse(readFileSync(new URL('../fixtures/parity.json', import.meta.url)));
const grid = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);

test('American odds are signed, in parentheses, and convert both ways', () => {
  assert.equal(american(110 / 210), '(-110)');
  assert.equal(american(0.2), '(+400)');
  assert.equal(american(0.5), '(+100)');
  for (const bad of [0, 1, -0.1, 2, NaN, null, undefined]) assert.equal(american(bad), '');
  close(fromAmerican('(-110)'), 0.5238, 1e-4); close(fromAmerican('+400'), 0.2); close(fromAmerican('EVEN'), 0.5);
  for (const bad of ['', 'x', '-99', '50', '1.5']) assert.equal(fromAmerican(bad), null);
  for (const p of grid) close(fromAmerican(american(p)), p, 0.0051);
  assert.equal(show(0.4, 'decimal'), '2.50'); assert.equal(show(0.4, 'cents'), '40¢');
});

test('Expected value is p × decimal odds − 1', () => {
  for (const p of grid) for (const price of [0.1, 0.35, 0.8]) close(expectedValue(p, price), p * (1 / price) - 1);
  close(expectedValue(0.4, 0.4), 0);
});

test('Fees follow the published schedule and round half to even', () => {
  close(takerFee(0.25, 100, 0.11), 2.06);                       // 2.0625
  close(takerFee(0.5, 1, 0.1), 0.02);                            // 2.5 cents rounds to 2
  close(takerFee(0.5, 3, 0.1), 0.08);                            // 7.5 cents rounds to 8
  assert.equal(takerFee(0, 10, 0.11), 0); assert.equal(takerFee(0.5, 0, 0.11), 0);
  for (const p of grid) assert.ok(original.fee(p) + 1e-9 >= takerFee(p, 100, 0.11) / 100 - 0.0051, 'the original allowance never undercharges by a cent');
});

test('Removing the margin keeps two sides summing to one', () => {
  for (const method of ['proportional', 'additive', 'power']) for (const [a, b] of [[0.55, 0.5], [0.3, 0.75], [0.12, 0.9]]) {
    close(noVig(a, b, method) + noVig(b, a, method), 1, 1e-6);
    assert.ok(noVig(a, b, method) < a);
  }
  assert.equal(noVig(0.5, null), null);
});

test('The target price breaks even and one cent more does not', () => {
  for (const p of grid.slice(4)) {
    const t = breakEvenPrice(p, 100, 0.11);
    if (!t) continue;
    assert.ok(costOf(t, 100, 0.11) <= p + 1e-9);
    if (t < 0.99) assert.ok(costOf(t + 0.01, 100, 0.11) > p);
  }
});

test('The browser reproduces Python forecasts', () => {
  const players = new Map(parity.model.players.map((p) => [p.id, p]));
  assert.ok(parity.cases.length >= 30);
  for (const c of parity.cases) {
    const f = forecast(parity.model, players.get(c.player), c);
    for (const key of ['ice', 'g', 'a']) close(f[key], c[key], 1e-9);
    close(tail(f.g + f.a, 2), c.p2, 1e-9);
    const product = Object.values(f.parts.g).slice(1).reduce((v, x) => v * Math.exp(x), f.parts.g.base);
    close(product, f.g, 1e-9);                                   // the explanation multiplies back to the forecast
  }
  for (const c of parity.live) close(shareLeft(parity.model.live, c.elapsed, c.lead), c.share, 1e-9);
});

test('Probabilities are ordered, bounded and agree with goals plus assists', () => {
  const player = parity.model.players[0];
  for (let g = 0.02; g < 1.2; g += 0.13) for (let a = 0.02; a < 1.8; a += 0.21) {
    const mean = { g, a }, p = Object.fromEntries(EVENTS.map((e) => [e.id, probability(parity.model, player, mean, e.stat, e.need)]));
    for (const k of ['g', 'a', 'p']) assert.ok(p[`${k}1`].p >= p[`${k}2`].p && p[`${k}2`].p >= p[`${k}3`].p);
    assert.ok(p.p1.p >= Math.max(p.g1.p, p.a1.p));
    for (const v of Object.values(p)) assert.ok(v.low <= v.p && v.p <= v.high && v.low >= 0 && v.high <= 1);
    close(1 - p.p1.p, (1 - p.g1.p) * (1 - p.a1.p));
  }
});

test('Live conditioning only counts what is left', () => {
  const { model } = parity, player = model.players[0], mean = { g: 0.4, a: 0.5 };
  const before = probability(model, player, mean, 'goals', 1), late = probability(model, player, mean, 'goals', 1, { left: shareLeft(model.live, 3400, 0), had: 0 });
  assert.ok(late.p < before.p / 2);
  const done = probability(model, player, mean, 'goals', 1, { left: 0.4, had: 1 });
  assert.equal(done.settled, true); assert.equal(done.p, 1); assert.equal(done.low, 1);
  assert.equal(probability(model, player, mean, 'goals', 2, { left: 0, had: 1 }).p, 0);
  for (let lead = -4; lead <= 4; lead++) { let last = Infinity; for (let t = 0; t <= 3600; t += 60) { const s = shareLeft(model.live, t, lead); assert.ok(s <= last + 1e-9 && s >= 0); last = Math.max(s, t < 1800 ? s : 0); } }
  assert.ok(shareLeft(model.live, 3600, 0, 300) > 0 && shareLeft(model.live, 3600, 0, 0) === 0);
});

test('The benchmark matches the archived site for every possible record', () => {
  const code = readFileSync(new URL('../../archive/v1/assets/slate-model.js', import.meta.url), 'utf8'), old = vm.runInNewContext(`${code};({ estimate, ceiling, fee })`);
  for (let n = 15; n <= 20; n++) for (let hits = 0; hits <= n; hits++) for (const [side, name] of [['yes', 'Yes'], ['no', 'No']]) {
    assert.equal(original.estimate(hits, n, side), old.estimate({ hits, n }, name)); assert.equal(original.ceiling(hits, n, side), old.ceiling({ hits, n }, name));
  }
  for (let c = 1; c < 100; c++) assert.equal(original.fee(c / 100), old.fee(c / 100));
});
test('The original estimate is unchanged', () => {
  close(original.estimate(15, 20), 17 / 24); close(original.estimate(15, 20, 'no'), 7 / 24);
  const limit = original.ceiling(15, 20);
  assert.ok(17 / 24 - limit - original.fee(limit) >= 0.05 - 1e-9 && 17 / 24 - (limit + 0.01) - original.fee(limit + 0.01) < 0.05);
  assert.equal(original.fromPlayer({ v1: [14, 9, 0, 0, 0, 0, 0, 0] }, 'g1'), null);
  close(original.fromPlayer({ v1: [20, 9, 0, 0, 0, 0, 0, 0] }, 'g1'), 11 / 24);
});

test('League days, year ends and clock changes', () => {
  assert.equal(dayKey(Date.parse('2026-12-13T03:00Z'), 'America/Chicago'), '2026-12-12');
  assert.equal(dayKey(Date.parse('2026-12-13T04:59Z')), '2026-12-12');
  assert.equal(dayKey(Date.parse('2026-12-13T05:00Z')), '2026-12-13');       // midnight Eastern
  assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(daysBetween('2027-02-27', '2027-03-01'), 2);
  assert.equal(validDay('2026-02-30'), false); assert.equal(validDay('nope'), false); assert.equal(validDay('2028-02-29'), true);
  const spring = Date.parse('2027-03-14T04:30Z');                             // 11:30 pm Eastern before clocks go forward
  assert.deepEqual(rollingDays(spring), ['2027-03-13', '2027-03-14', '2027-03-15']);
  const autumn = Date.parse('2026-11-01T04:30Z');
  assert.deepEqual(rollingDays(autumn), ['2026-11-01']);
  const now = 1e12, hour = 3600000;
  assert.deepEqual([-1, 0, 1, 23, 24, 25].filter((h) => inNext24(now + h * hour, now)), [1, 23]);
});

test('Names match across accents, nicknames and suffixes, and collisions are refused', () => {
  assert.equal(cleanName('René Müller-Ström Jr.'), 'renemullerstrom');
  assert.equal(clubCode('tb'), 'TBL'); assert.equal(clubCode('UTAH'), 'UTA'); assert.equal(clubCode('BOS'), 'BOS');
  const list = directory([{ name: 'Matthew Sample', team: 'NYR', pos: 'C' }, { name: 'J.T. Sample', team: 'NYR', pos: 'C' }, { name: 'Twin Person', team: 'VAN', pos: 'C', id: 1 }, { name: 'Twin Person', team: 'VAN', pos: 'D', id: 2 }]);
  assert.equal(list.find('Matt Sample', 'NYR').player.name, 'Matthew Sample');
  assert.equal(list.find('JT Sample', 'NYR').player.name, 'J.T. Sample');
  assert.deepEqual(list.find('Twin Person', 'VAN'), { problem: 'ambiguous' });
  assert.equal(list.find('Twin Person', 'VAN', 'D').player.id, 2);
  assert.deepEqual(list.find('Matt Sample', 'BOS'), { problem: 'unknown' });  // traded: the club no longer matches
});

const facts = { open: true, healthy: true, dress: 0.95, tested: true };
const quote = (ask, over = {}) => ({ ask, size: 100, status: 'open', confirmed: true, readAt: 1000, rate: 0.11, ...over });
test('Quote states cover every condition', () => {
  const at = (q, now, o) => quoteState(q, now, o);
  assert.equal(at(quote(0.4), 2000), 'FRESH'); assert.equal(at(quote(0.4), 2000, { live: true }), 'LIVE');
  assert.equal(at(quote(0.4), 61000), 'FRESH'); assert.equal(at(quote(0.4), 61001), 'DELAYED'); assert.equal(at(quote(0.4), 200000), 'STALE');
  assert.equal(at(quote(0.4, { confirmed: false }), 2000), 'UNVERIFIED'); assert.equal(at(quote(0.4, { readAt: NaN }), 2000), 'UNVERIFIED');
  assert.equal(at(quote(0.4, { status: 'suspended' }), 2000), 'SUSPENDED'); assert.equal(at(quote(null), 2000), 'UNAVAILABLE'); assert.equal(at(null, 2000), 'UNAVAILABLE');
  assert.equal(at(quote(0.4), 2000, { final: true }), 'SETTLED');
  assert.equal(at(quote(0.4, { changedAt: 0 }), 2000), 'FRESH');               // a quiet book is still a current book
});

test('A price clears only when every check passes', () => {
  const base = { forecast: { p: 0.5, low: 0.46, high: 0.54 }, quote: quote(0.42), other: 0.6, contracts: 100, state: 'FRESH', facts };
  assert.equal(assess(base).status, 'clears');
  const fails = [[{ state: 'DELAYED' }, 'fresh'], [{ quote: quote(0.42, { size: 3 }) }, 'size'], [{ other: 0.75 }, 'spread'], [{ facts: { ...facts, healthy: false } }, 'health'], [{ facts: { ...facts, dress: 0.4 } }, 'dress'],
    [{ facts: { ...facts, open: false } }, 'game'], [{ facts: { ...facts, tested: false } }, 'tested'], [{ quote: quote(0.47), other: 0.55 }, 'value'], [{ quote: quote(0.2), other: 0.82 }, 'plausible']];
  for (const [change, name] of fails) { const r = assess({ ...base, ...change }); assert.notEqual(r.status, 'clears'); assert.ok(r.failed.includes(name), `${name}: ${r.failed}`); }
  assert.equal(assess({ ...base, quote: quote(0.2), other: 0.82 }).status, 'suspect');
  assert.equal(assess({ ...base, quote: null }).status, 'unpriced');
  const no = opposite({ p: 0.5, low: 0.45, high: 0.56 });
  close(no.low, 0.44); close(no.high, 0.55);
});
