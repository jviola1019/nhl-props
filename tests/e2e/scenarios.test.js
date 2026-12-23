// The situations the board has to survive, each played out in a real browser against pretend providers.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, contract, fairBoard, game, HOUR, MINUTE, MODEL, NOON, open, serve, slug, squad, world } from './world.js';

let browser, site;
before(async () => { site = await serve(); browser = await chromium.launch(); });
after(async () => { await browser.close(); site.close(); });
const NONE = 'No qualifying opportunities at current prices.';
const [star, second] = squad('TBL'), [rival] = squad('FLA');
const play = (name, run) => test(name, async () => { const pages = []; try { await run(async (...a) => { const p = await open(browser, site.url, ...a); pages.push(p); return p; }); for (const p of pages) assert.deepEqual(p.errors, [], 'no page errors'); } finally { for (const p of pages) await p.context().close(); } });
const text = (page, where = '#view') => page.locator(where).innerText();
const has = async (page, value, where) => { const t = await text(page, where); assert.ok(value instanceof RegExp ? value.test(t) : t.includes(value), `expected ${value} in:\n${t.slice(0, 700)}`); };
const lacks = async (page, value) => { const t = await text(page); assert.ok(!(value instanceof RegExp ? value.test(t) : t.includes(value)), `did not expect ${value}`); };
/** A board where exactly one contract is badly mispriced. */
function bargain() { const w = world(), list = fairBoard(w.games[0], 0.02), pick = list.find((c) => c.player === star && c.stat === 'assists'); pick.bid -= 0.13; pick.ask -= 0.13; w.markets['501'] = list; return { w, pick }; }

describe('Scenarios', { concurrency: 6 }, () => {
play('No games today: the next game day is shown and explained', async (go) => {
  const w = world({ now: Date.parse('2026-12-24T18:00:00Z'), calendar: ['2026-12-23', '2026-12-26'] }), page = await go(w);
  await has(page, 'Saturday, December 26', 'h1'); await has(page, 'No games today. Showing the next game day.'); await has(page, NONE); await has(page, 'has not posted player prices');
  await page.getByRole('button', { name: 'Today' }).click(); await page.settle(); await has(page, 'No NHL games on this date. The next game day is Saturday, December 26.');
});

play('Today, tomorrow and the rolling 24 hours pick different games', async (go) => {
  const w = world({ games: [game('601', 'TBL', 'FLA', '2026-12-26T17:00Z', { state: 'final', name: 'STATUS_FINAL', detail: 'Final', score: [2, 1] }), game('602', 'TOR', 'MTL', '2026-12-27T00:00Z'), game('603', 'COL', 'DAL', '2026-12-27T17:30Z'), game('604', 'BOS', 'NYR', '2026-12-28T00:00Z')] }), page = await go(w, '#/games');
  const games = () => page.locator('.games li').count();
  await page.getByRole('button', { name: 'Today' }).click(); await page.settle(); assert.equal(await games(), 2);
  await page.getByRole('button', { name: 'Tomorrow' }).click(); await page.settle(); assert.equal(await games(), 2); await has(page, 'Stars'); await has(page, 'Rangers');
  await page.getByRole('button', { name: 'Next 24 hours' }).click(); await page.settle(); assert.equal(await games(), 2); await has(page, 'Canadiens'); await has(page, 'Stars'); await lacks(page, 'Rangers');
  assert.match(page.url(), /when=24h/); await page.reload(); await page.pass(3000); assert.equal(await games(), 2);       // the address carries the choice
});

play('A late game still counts as tonight after midnight', async (go) => {
  const w = world({ now: Date.parse('2026-12-27T05:30:00Z'), games: [game('701', 'COL', 'LAK', '2026-12-27T03:30Z', { state: 'live', name: 'STATUS_IN_PROGRESS', detail: '5:00 - 2nd', period: 2, clock: '5:00', score: [1, 1], people: [{ player: squad('COL')[0], team: 'COL', goals: 0, assists: 0 }, { player: squad('LAK')[0], team: 'LAK', goals: 0, assists: 0 }] })] }), page = await go(w);
  await has(page, '5:00 - 2nd'); await has(page, 'Avalanche');
});

play('The clock change does not move a game to another day', async (go) => {
  const w = world({ now: Date.parse('2027-03-14T15:00:00Z'), games: [game('801', 'TBL', 'FLA', '2027-03-14T23:00Z'), game('802', 'TOR', 'MTL', '2027-03-15T02:30Z')] }), page = await go(w, '#/games');
  assert.equal(await page.locator('.games li').count(), 2); await has(page, '6:00 PM CDT'); await has(page, '9:30 PM CDT'); await has(page, 'Sunday, March 14');
});

play('Postponed games are named and never forecast; delayed games cannot qualify', async (go) => {
  const { w } = bargain(); w.games[1].state = 'halted'; w.games[1].name = 'STATUS_POSTPONED'; w.games[1].detail = 'Postponed'; w.games[0].name = 'STATUS_DELAYED';
  const page = await go(w); await has(page, 'Postponed'); await has(page, 'delayed'); await has(page, NONE); await has(page, /fails? another check/);
  await page.visit('#/games/502'); await has(page, 'This game is not being played as scheduled.'); await page.visit('#/props'); assert.equal(await page.locator('tr', { hasText: 'TOR at MTL' }).count(), 0);
});

play('One mispriced contract is found, shown once and recorded for the forward test', async (go) => {
  const { w } = bargain(), page = await go(w); await page.pass(3000);
  await has(page, '1 price clears every check'); await has(page, star.name, '.picks'); await has(page, 'never been tested against past prices');
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem('icewire-log-v1'))); assert.equal(log.length, 1); assert.equal(log[0].why, 'cleared'); assert.equal(log[0].result, null);
  await page.visit('#/props?status=clears'); assert.equal(await page.locator('.board tbody tr').count(), 1);
});

play('Fairly priced boards produce no pick', async (go) => { const w = world(); w.markets['501'] = fairBoard(w.games[0], 0.01); const page = await go(w); await page.pass(3000); await has(page, NONE); await has(page, /\d+ contracts were compared/); });

play('A wild disagreement is treated as missing news, not as value', async (go) => {
  const w = world(); w.markets['501'] = [contract(star, 'points', 1, 0.2, 0.22)]; const page = await go(w); await page.pass(2000); await has(page, NONE);
  await page.visit('#/props?status=suspect'); await page.locator('.prop').first().click(); await has(page, 'Check the news first'); await has(page, 'Disagreement is believable');
});

play('Pregame, live and final are reconciled without a reload', async (go) => {
  const w = world({ games: [game('501', 'TBL', 'FLA', NOON + 2 * MINUTE)] }), g = w.games[0]; w.markets['501'] = [contract(star, 'goals', 1, 0.3, 0.32), contract(rival, 'goals', 1, 0.3, 0.32)];
  const page = await go(w, '#/games/501'); await has(page, '1+ points'); await has(page, 'Dresses');
  Object.assign(g, { state: 'live', name: 'STATUS_IN_PROGRESS', detail: '10:00 - 1st', period: 1, clock: '10:00', score: [1, 0], people: [...squad('TBL').slice(0, 12).map((player) => ({ player, team: 'TBL', goals: player === star ? 1 : 0, assists: 0 })), ...squad('FLA').slice(0, 12).map((player) => ({ player, team: 'FLA', goals: 0, assists: 0 }))], plays: [{ period: 1, clock: '6:00', club: 'TBL', goal: true, score: [1, 0], text: 'Sample goal' }] });
  await page.pass(90000, 2000); await has(page, '10:00 - 1st'); await has(page, 'Lineup confirmed.'); await has(page, 'Done'); await lacks(page, 'Dresses');
  await page.visit('#/props?stat=goals&line=1'); assert.equal(await page.locator('tr', { hasText: star.name }).count(), 0, 'a goal already scored is not an opportunity');
  assert.ok(await page.locator('tr', { hasText: rival.name }).count() > 0); await page.locator('tr', { hasText: rival.name }).locator('.prop').first().click(); await has(page, 'live scores arrive too late');
  Object.assign(g, { state: 'final', name: 'STATUS_FINAL', detail: 'Final', period: 3, clock: '0:00', score: [3, 1] });
  await page.pass(45000, 3000); await page.visit('#/games/501'); await has(page, 'Final'); await page.visit('#/games/501?tab=flow'); await has(page, 'Sample goal'); await page.visit('#/games/501?tab=forecast'); await has(page, 'This game is over.'); await page.visit('#/props'); await has(page, 'No props to show.');
});

play('Without an injury report nothing can qualify', async (go) => { const { w } = bargain(); w.down.add('injuries'); const page = await go(w); await page.pass(3000); await has(page, NONE); await has(page, 'The injury report is unavailable, so nothing can qualify.'); });

play('An injured player is excluded even at a good price', async (go) => { const { w } = bargain(); w.injured = [{ player: star, status: 'Day-To-Day' }]; const page = await go(w); await page.pass(3000); await has(page, NONE); await has(page, '1 player on the injury report is excluded.'); });

play('Missing and suspended markets are labelled, not guessed', async (go) => {
  const w = world(); w.markets['501'] = [contract(star, 'goals', 1, 0.2, 0.22, { status: 'MARKET_STATUS_SUSPENDED' })]; const page = await go(w, '#/markets'); await page.pass(1000);
  await has(page, 'Suspended'); await page.visit('#/markets?game=502'); await has(page, 'Polymarket US has no event for this game yet.'); await page.visit(''); await has(page, NONE);
});

play('A price that stops updating loses its fresh label and its pick', async (go) => {
  const { w } = bargain(), page = await go(w, '#/props?status=priced'); await page.pass(3000); await has(page, 'Fresh'); const cleared = page.locator('.v-clears'); assert.equal(await cleared.count(), 1);
  w.down.add('book'); w.down.add('listing'); await page.pass(70000, 5000); assert.equal(await cleared.count(), 0); assert.ok(!(await text(page, '.board')).includes('Fresh'));
  await page.pass(180000, 10000); await has(page, 'Stale'); await page.visit(''); await has(page, NONE);
  w.down.clear(); await page.pass(330000, 15000); await has(page, '1 price clears every check');                // and it recovers by itself
});

play('Timeouts, errors and unreadable replies leave the rest of the board working', async (go) => {
  for (const fault of ['listing', 'listing:500', 'listing:junk']) { const w = world(); w.down.add(fault); const page = await go(w); await page.pass(4000); await has(page, 'Polymarket US could not be reached'); await has(page, 'Highest forecasts'); await page.visit('#/settings'); await has(page, 'Unavailable'); }
  const w = world(); w.down.add('site.web.api.espn.com'); const page = await go(w); await page.pass(2000); await has(page, '3 games');                                  // second host takes over
});

play('With no schedule at all, player research still works', async (go) => {
  const w = world(); w.down.add('slate'); const page = await go(w); await page.pass(4000); await has(page, 'The schedule could not be loaded.'); await page.visit(`#/players/${star.id}`); await has(page, star.name); await has(page, 'example matchup');
});

play('If forecasts fail to load the page says so and retries', async (go) => { const w = world(); w.down.add('model'); const page = await go(w); await page.pass(3000); await has(page, 'Forecasts could not be loaded.'); w.down.clear(); await page.pass(40000, 2000); await has(page, 'Highest forecasts'); });

play('Players without enough games get a forecast but no original estimate', async (go) => {
  const rookie = MODEL.players.find((p) => p.season[0] < 10 && p.v1[0] < 15), w = world(), page = await go(w, `#/players/${rookie.id}`); await has(page, rookie.name); await has(page, 'Under 15 games'); await page.visit('#/players/1'); await has(page, 'This player has not appeared this season.');
});

play('A traded player is moved to the club that lists them', async (go) => {
  const moved = squad('SEA')[0], w = world(); w.markets['501'] = [contract(moved, 'points', 1, 0.4, 0.42, { team: 'TBL' })]; const page = await go(w, '#/props?status=priced'); await page.pass(1000);
  await has(page, moved.name); await has(page, 'TBL at FLA'); await page.visit(`#/players/${moved.id}`); await has(page, 'Now with Tampa Bay Lightning.');
});

play('Names that fit nobody are counted and left out', async (go) => { const w = world(); w.markets['501'] = [contract(star, 'points', 1, 0.6, 0.62), contract(second, 'points', 1, 0.5, 0.52, { name: 'Nobody Atall' })]; const page = await go(w); await page.pass(1000); await has(page, 'could not be tied to one player'); await page.visit('#/markets'); await has(page, 'No match'); });

play('A lineup scratch closes that player\'s props', async (go) => {
  const g = game('501', 'TBL', 'FLA', NOON - 20 * MINUTE, { state: 'live', name: 'STATUS_IN_PROGRESS', detail: '12:00 - 1st', period: 1, clock: '12:00' }); g.people = [...squad('TBL').slice(0, 10), ...squad('FLA').slice(0, 10)].map((player) => ({ player, team: player.team, goals: 0, assists: 0, scratched: player === star }));
  const w = world({ games: [g] }); w.markets['501'] = [contract(star, 'goals', 1, 0.2, 0.22), contract(second, 'goals', 1, 0.2, 0.22)]; const page = await go(w, '#/props'); await page.pass(2000);
  assert.equal(await page.locator('tr', { hasText: star.name }).count(), 0); assert.ok(await page.locator('tr', { hasText: second.name }).count() > 0);
});

play('Going offline is announced and nothing is requested until the connection returns', async (go) => {
  const w = world(), page = await go(w); await page.context().setOffline(true); await page.evaluate(() => dispatchEvent(new Event('offline'))); await page.settle(); assert.ok(await page.locator('#offline').isVisible());
  const before = JSON.stringify(w.calls); await page.pass(600000, 60000); assert.equal(JSON.stringify(w.calls), before); await page.context().setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.pass(3000); assert.ok(!(await page.locator('#offline').isVisible())); assert.notEqual(JSON.stringify(w.calls), before);
});

play('A hidden tab stops polling', async (go) => { const w = world(), page = await go(w); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); }); const before = JSON.stringify(w.calls); await page.pass(900000, 60000); assert.equal(JSON.stringify(w.calls), before); });

play('Fast filter changes end on the last one, in the address and on screen', async (go) => {
  const w = world(); w.markets['501'] = fairBoard(w.games[0]); const page = await go(w, '#/props');
  for (const s of ['points', 'goals', 'assists', 'points', 'goals']) await page.locator('[data-set=stat]').selectOption(s); await page.locator('[data-set=q]').fill(star.name.slice(0, 5)); await page.locator('[data-set=q]').fill(star.name); await page.clock.runFor(400); await page.settle();
  assert.match(page.url(), /stat=goals/); const rows = await page.locator('.board tbody tr').allInnerTexts(); assert.ok(rows.length > 0); assert.ok(rows.every((r) => r.includes(star.name) && /goals/.test(r)));
  await page.getByRole('button', { name: 'Clear filters' }).click(); await page.settle(); assert.ok(!page.url().includes('stat=')); assert.equal(await page.locator('[data-set=q]').inputValue(), '');
});

play('Sorting is stable, reversible and shareable; unpriced rows stay last', async (go) => {
  const w = world(); w.markets['501'] = fairBoard(w.games[0]); const page = await go(w, '#/props'); await page.getByRole('button', { name: 'Expected return' }).click(); await page.settle();
  const values = async () => (await page.locator('td.c-ev').allInnerTexts()).filter(Boolean).map(parseFloat), down = await values(); assert.deepEqual(down, [...down].sort((a, b) => b - a)); assert.equal(await page.locator('th.c-ev').getAttribute('aria-sort'), 'descending');
  await page.getByRole('button', { name: 'Expected return' }).click(); await page.settle(); const up = await values(); assert.deepEqual(up, [...up].sort((a, b) => a - b)); assert.equal(up.length, 40, 'priced rows first'); assert.match(page.url(), /sort=ev&dir=asc/);
});

play('Refreshing everything at once shares requests', async (go) => { const w = world(), page = await go(w, '#/settings'); const before = w.calls.injuries; w.delay = 700; await page.evaluate(() => { for (let i = 0; i < 5; i++) document.querySelector('[data-act=refresh]').click(); }); for (let i = 0; i < 8; i++) await page.pass(1000, 250); assert.equal(w.calls.injuries, before + 1); });

play('Rows hold still while the pointer is on them, then can be re-sorted', async (go) => {
  const w = world(); w.markets['501'] = fairBoard(w.games[0]); const page = await go(w, '#/props?status=priced'); await page.pass(2000); const names = () => page.locator('.board tbody th').allInnerTexts(), first = await names();
  await page.locator('.board tbody tr').nth(2).hover(); for (const c of w.markets['501']) { c.bid = Math.max(0.02, c.bid - (c.player.id % 7) / 100); c.ask = c.bid + 0.02; } await page.pass(35000, 5000); assert.deepEqual(await names(), first); assert.ok(await page.getByRole('button', { name: 'Sort again' }).isVisible());
  await page.getByRole('button', { name: 'Sort again' }).click(); await page.settle(); assert.notDeepEqual(await names(), first);
});

play('A refresh keeps focus, scroll, typed text and open panels', async (go) => {
  const w = world(); w.markets['501'] = fairBoard(w.games[0]); const page = await go(w, '#/props'); await page.locator('[data-set=q]').focus(); await page.keyboard.type('a'); await page.clock.runFor(300); await page.locator('.prop').nth(2).click(); await page.locator('[data-set=q]').focus(); await page.evaluate(() => scrollTo(0, 300)); await page.pass(40000, 5000);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.set), 'q'); assert.equal(await page.locator('[data-set=q]').inputValue(), 'a'); assert.equal(await page.evaluate(() => scrollY), 300); assert.equal(await page.locator('.board [aria-expanded=true]').count(), 1); assert.equal(await page.locator('.board .more').count(), 1);
});

play('Saved props survive a reload, and saves from the old version are kept', async (go) => {
  const w = world(); w.markets['501'] = [contract(star, 'points', 1, 0.6, 0.62)]; const page = await go(w, '#/props?status=priced', { storage: { 'icewire-watch-v1': JSON.stringify(['old-market-Yes']) } }); await page.getByRole('button', { name: /^Save / }).first().click(); await page.settle();
  assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('icewire-watch-v1')))).length, 2); await page.reload(); await page.pass(4000); await page.visit('#/watchlist'); await has(page, star.name); await has(page, 'Saved in an earlier version: old-market-Yes');
});

play('Recorded prices settle from the final box score', async (go) => {
  const w = world(); w.markets['501'] = [contract(star, 'points', 1, 0.6, 0.62)]; const page = await go(w, '#/props?status=priced'); await page.pass(2000); await page.getByRole('button', { name: /^Save / }).first().click(); await page.settle();
  Object.assign(w.games[0], { state: 'final', name: 'STATUS_FINAL', detail: 'Final', period: 3, score: [2, 0], people: [{ player: star, team: 'TBL', goals: 1, assists: 0 }, { player: rival, team: 'FLA', goals: 0, assists: 0 }] }); w.now += 11 * HOUR; await page.clock.setSystemTime(w.now); await page.visit('#/watchlist'); await page.pass(3000);
  await has(page, 'Settled props'); await has(page, 'far too few to judge a rule'); const log = await page.evaluate(() => JSON.parse(localStorage.getItem('icewire-log-v1'))); assert.ok(['won', 'lost'].includes(log[0].result));
});

play('Odds format, time zone and theme apply everywhere and persist', async (go) => {
  const w = world(); w.markets['501'] = [contract(star, 'points', 1, 0.6, 0.62)]; const page = await go(w, '#/settings'); await page.locator('[data-setting=odds]').selectOption('decimal'); await page.locator('[data-setting=zone]').selectOption('America/New_York'); await page.locator('[data-setting=theme]').selectOption('dark'); await page.settle();
  await page.visit('#/props?status=priced'); await page.pass(1000); await has(page, '1.61'); await page.visit('#/games'); await has(page, '7:00 PM EST'); await page.reload(); await page.pass(2000); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark'); await has(page, '7:00 PM EST');
});

play('Old addresses still open the right page', async (go) => {
  const w = world(), page = await go(w); await page.goto(`${site.url}game.html?day=20261226&game=501`); await page.pass(3000); assert.match(page.url(), /#\/games\/501/); await has(page, 'Tampa Bay Lightning');
  await page.goto(`${site.url}index.html?slate=2026-12-26`); await page.pass(2000); assert.match(page.url(), /when=2026-12-26/); await page.goto(`${site.url}index.html?window=24h`); await page.pass(2000); await has(page, 'Next 24 hours', 'h1');
});

play('Damaged addresses still open a page', async (go) => { for (const bad of ['#/players/%', '#/constructor', '#/__proto__/x', '#/games/%E0%A4%A']) { const page = await go(world(), bad); assert.ok((await text(page)).length > 20, bad); await page.visit('#/props'); await has(page, 'Props', 'h1'); } });

play('The chosen day follows you between pages, filters and clearing', async (go) => {
  const w = world({ games: [game('602', 'TOR', 'MTL', '2026-12-27T00:00Z'), game('603', 'COL', 'DAL', '2026-12-27T23:30Z')] }), page = await go(w); await page.getByRole('button', { name: 'Tomorrow' }).click(); await page.settle();
  await page.locator('.boards a', { hasText: 'Props' }).click(); await page.settle(); assert.match(page.url(), /when=tomorrow/); await page.locator('[data-set=stat]').selectOption('goals'); await page.settle(); await has(page, 'December 27'); await page.getByRole('button', { name: 'Clear filters' }).click(); await page.settle(); await has(page, 'December 27'); assert.match(page.url(), /when=tomorrow/);
  await page.getByRole('button', { name: 'Next game day' }).click(); await page.settle(); await has(page, 'December 26'); assert.ok(!page.url().includes('when='));
});

play('A prop saved before it has a price stays saved when the price is posted', async (go) => {
  const w = world(), page = await go(w, `#/props?q=${encodeURIComponent(star.name)}&stat=points&line=1&side=Yes`); await page.getByRole('button', { name: /^Save / }).first().click(); await page.settle(); await page.locator('.prop').first().click(); await page.settle();
  w.markets['501'] = [contract(star, 'points', 1, 0.6, 0.62)]; await page.pass(200000, 10000); await has(page, /\([+-]\d+\)/, 'td.c-cost'); assert.equal(await page.getByRole('button', { name: /^Saved / }).count(), 1); assert.equal(await page.locator('.board .more').count(), 1, 'the open panel stays open');
});

play('A save made with an exchange name follows the prop to its new name', async (go) => {
  const w = world(); w.markets['501'] = [contract(star, 'points', 1, 0.6, 0.62)]; const page = await go(w, '#/watchlist', { storage: { 'icewire-watch-v1': JSON.stringify([`${slug(w.games[0], star, 'points', 1)}-Yes`]) } }); await page.pass(2000); await has(page, star.name); await lacks(page, 'Saved in an earlier version');
});

play('Good candidates are confirmed even behind many implausible ones', async (go) => {
  const w = world(), people = [...squad('TBL').slice(0, 14), ...squad('FLA').slice(0, 14)]; w.markets['501'] = [...people.flatMap((p) => [contract(p, 'points', 1, 0.05, 0.07), contract(p, 'assists', 1, 0.05, 0.07)]).filter((c) => c.player !== star), ...fairBoard(w.games[0], 0.02).filter((c) => c.player === star).map((c) => ({ ...c, bid: c.bid - 0.12, ask: c.ask - 0.12 }))];
  const page = await go(w); await page.pass(4000); await has(page, /clears? every check/); await has(page, star.name, '.picks');
});

play('A player has the same forecast on every page, including back-to-back nights', async (go) => {
  const w = world({ games: [game('500', 'BOS', 'FLA', '2026-12-26T00:00Z', { state: 'final', name: 'STATUS_FINAL', detail: 'Final', score: [2, 1] }), game('501', 'TBL', 'FLA', '2026-12-27T00:00Z')] }), page = await go(w, `#/props?q=${encodeURIComponent(star.name)}&stat=points&line=1&side=Yes`); await page.pass(1000);
  const listed = await page.locator('td.c-fair').first().innerText(); await page.visit(`#/players/${star.id}`); await page.pass(1000); assert.ok((await page.locator('tr', { hasText: '1+ points' }).innerText()).includes(listed), listed);
});

play('Crests load small, and fall back to the full picture', async (go) => {
  const drawn = (page) => page.locator('img.crest').evaluateAll((l) => l.length > 0 && l.every((i) => i.naturalWidth > 0)), games = () => [game('501', 'TBL', 'FLA', '2026-12-27T00:00Z', { crests: true })];
  const w = world({ games: games() }), page = await go(w); await page.pass(1000); assert.ok(await drawn(page)); assert.ok(w.calls.smallCrest); assert.equal(w.calls.fullCrest, undefined);
  const broken = world({ games: games(), down: new Set(['smallCrest']) }), other = await go(broken); await other.pass(1500); assert.ok(await drawn(other)); assert.ok(broken.calls.fullCrest);
});

play('A late injury report is acted on at once, not at the next half-minute', async (go) => {
  const { w, pick } = bargain(); let release; w.held = { injuries: new Promise((r) => { release = r; }) }; const page = await go(w); await page.pass(4000); await has(page, NONE);
  release(); await page.pass(3000); await lacks(page, NONE); await has(page, pick.player.name);
});

play('Every price on screen is confirmed on the first sweep', async (go) => {
  for (const page of await Promise.all([1, 2, 3, 4].map(() => { const w = world(); w.markets['501'] = fairBoard(w.games[0], 0.02); return go(w, '#/props'); }))) { await page.pass(4000); await has(page, 'Fresh', '.board'); assert.ok(!(await text(page, '.board')).includes('Not confirmed')); }
});

play('Text from providers is shown as text, never run', async (go) => {
  const w = world(); w.games[0].detail = '<img src=x onerror="window.hit=1">'; w.games[0].state = 'halted'; w.games[0].name = 'STATUS_POSTPONED'; w.markets['502'] = [contract(squad('TOR')[0], 'points', 1, 0.5, 0.52, { name: '<script>window.hit=1</script>' })]; const page = await go(w); await page.visit('#/markets?game=502'); await page.pass(1000);
  await has(page, '<script>window.hit=1</script>'); assert.equal(await page.evaluate(() => window.hit), undefined); await page.visit('#/players?q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E'); await has(page, 'No player matches.');
});
});
