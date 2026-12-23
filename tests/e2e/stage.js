// One full board used by the layout, accessibility, visual and speed tests.
import { contract, fairBoard, game, NOON, HOUR, squad, world } from './world.js';

export function stage() {
  const live = game('504', 'BOS', 'NYR', NOON - HOUR, { state: 'live', name: 'STATUS_IN_PROGRESS', detail: '8:20 - 2nd', period: 2, clock: '8:20', score: [2, 1] });
  live.people = [...squad('BOS').slice(0, 14), ...squad('NYR').slice(0, 14)].map((player, i) => ({ player, team: player.team, goals: i % 9 === 0 ? 1 : 0, assists: i % 5 === 0 ? 1 : 0 }));
  live.plays = Array.from({ length: 34 }, (_, i) => ({ period: i < 20 ? 1 : 2, clock: i < 20 ? `${i}:10` : `${i - 20}:0${i % 9}`.slice(0, 5), club: i % 3 ? 'BOS' : 'NYR', goal: [4, 12, 25].includes(i), score: [1, 1], text: 'Sample goal, assists: none' }));
  const w = world({ games: [live, game('501', 'TBL', 'FLA', '2026-12-27T00:00Z'), game('502', 'TOR', 'MTL', '2026-12-27T00:00Z'), game('503', 'COL', 'DAL', '2026-12-27T02:00Z')], injured: [{ player: squad('FLA')[4] }, { player: squad('TBL')[5], status: 'Injured Reserve' }] });
  const list = fairBoard(w.games[1], 0.02), pick = list.find((c) => c.stat === 'assists'); pick.bid -= 0.13; pick.ask -= 0.13;
  w.markets['501'] = list; w.markets['504'] = [contract(squad('BOS')[1], 'goals', 1, 0.1, 0.12), contract(squad('NYR')[1], 'goals', 1, 0.1, 0.12, { status: 'MARKET_STATUS_SUSPENDED' })];
  return w;
}
const star = squad('TBL')[0].id;
export const PAGES = { overview: '#/', props: '#/props', games: '#/games', forecast: '#/games/501', prices: '#/games/501?tab=prices', flow: '#/games/504?tab=flow', box: '#/games/504?tab=box', live: '#/games/504?tab=forecast', players: '#/players', player: `#/players/${star}`, markets: '#/markets?game=501', lab: '#/lab', watchlist: '#/watchlist', settings: '#/settings', more: '#/more' };
export const STORED = { 'icewire-watch-v1': JSON.stringify([`501-${star}-assists-1-Yes`, 'older-market-Yes']) };
