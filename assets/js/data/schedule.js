// ESPN's public site feed: schedule, scores, injuries, box scores. It is undocumented, so every shape is checked.
import { clubCode, cleanName } from '../engine/names.js';
import { dayKey } from '../engine/time.js';
import { getJSON } from './http.js';

const HOSTS = ['https://site.web.api.espn.com', 'https://site.api.espn.com'];
const PATH = '/apis/site/v2/sports/hockey/nhl/';
let host = 0;

/** Try the host that last worked, then the other one. */
async function espn(path, from, validate, options) {
  try { return await getJSON(HOSTS[host] + PATH + path, { from, validate, ...options }); }
  catch (first) {
    try { const data = await getJSON(HOSTS[1 - host] + PATH + path, { from, validate, retries: 0, force: true }); host = 1 - host; return data; }
    catch { throw first; }
  }
}
const need = (ok, what) => { if (!ok) throw new Error(`Unexpected ${what} format`); };
export function picture(value) { try { const u = new URL(value); return u.origin === 'https://a.espncdn.com' && u.pathname.startsWith('/i/') ? u.href : ''; } catch { return ''; } }
export function seconds(value) { const m = /^(\d+):([0-5]\d)$/.exec(String(value)); if (m) return Number(m[1]) * 60 + Number(m[2]); const s = /^([0-5]?\d)(\.\d)?$/.exec(String(value)); return s ? Number(s[1]) : null; }

function club(entry) {
  const t = entry.team || {};
  return { id: String(t.id || entry.id), code: clubCode(t.abbreviation), abbr: t.abbreviation || '', name: t.displayName || '', short: t.shortDisplayName || t.name || t.displayName || '', logo: picture(t.logo || t.logos?.[0]?.href),
    score: entry.score === undefined || entry.score === '' ? null : Number(entry.score), record: (entry.records || entry.record || []).find((r) => r.type === 'total')?.summary || '' };
}

const HALTED = /POSTPON|CANCEL|SUSPEND|FORFEIT/i;
export function parseGame(id, contest, status) {
  const away = contest?.competitors?.find((c) => c.homeAway === 'away'), home = contest?.competitors?.find((c) => c.homeAway === 'home');
  const start = Date.parse(contest?.date);
  if (!away || !home || !Number.isFinite(start)) return null;
  const type = (status || contest.status)?.type || {}, period = Number((status || contest.status)?.period) || 0, clock = seconds((status || contest.status)?.displayClock);
  const halted = HALTED.test(type.name || '');
  return { id: String(id), start, day: dayKey(start), away: club(away), home: club(home), venue: contest.venue?.fullName || '', neutral: contest.neutralSite === true,
    state: halted ? 'halted' : type.state === 'in' ? 'live' : type.state === 'post' ? 'final' : 'pre', delayed: /DELAY/i.test(type.name || ''), detail: type.shortDetail || type.detail || '', period, clock,
    paused: /intermission|end of|end period/i.test(`${type.detail} ${type.shortDetail} ${type.name}`) };
}

export function parseSlate(data) {
  need(Array.isArray(data?.events), 'schedule');
  const games = data.events.map((e) => parseGame(e.id, e.competitions?.[0], e.status));
  need(games.every(Boolean), 'schedule');
  const seen = new Map(games.map((g) => [g.id, g]));
  return { games: [...seen.values()].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)), days: (data.leagues?.[0]?.calendar || []).filter((d) => typeof d === 'string').map((d) => d.slice(0, 10)) };
}
export const slate = (day) => espn(`scoreboard?dates=${day.replaceAll('-', '')}`, 'Schedule and scores', parseSlate);

const FLAG = [[/injured reserve|^ir/i, 'Injured reserve'], [/^out|suspen/i, 'Out'], [/doubt/i, 'Doubtful'], [/day.to.day|question|probable/i, 'Day to day']];
export function parseInjuries(data) {
  need(Array.isArray(data?.injuries), 'injury report');
  const rows = [];
  for (const team of data.injuries) for (const item of team.injuries || []) {
    const label = FLAG.find(([test]) => test.test(item.status || ''))?.[1];
    if (label && item.athlete?.displayName) rows.push({ club: team.displayName || '', key: `${cleanName(team.displayName)}/${cleanName(item.athlete.displayName)}`, name: item.athlete.displayName, pos: item.athlete.position?.abbreviation || '', label, note: item.type?.description || '', date: item.date || '' });
  }
  need(data.injuries.length === 0 || rows.length > 0, 'injury report');
  return rows;
}
export const injuries = () => espn('injuries', 'Injury report', parseInjuries, { timeout: 20000 });

const SKATERS = new Set(['forwards', 'defenses', 'defensemen', 'defencemen', 'defenders', 'defense', 'skaters']);
export function parseSummary(data, id) {
  need(String(data?.header?.id) === String(id), 'box score');
  const contest = data.header.competitions?.[0], game = parseGame(id, contest, contest?.status);
  need(game, 'box score');
  const people = [], seen = new Set(), number = (v) => (v !== '' && v != null && Number(v) >= 0 && Number(v) <= 200 ? Number(v) : null);
  for (const side of data.boxscore?.players || []) for (const group of side.statistics || []) {
    const goalie = group.name === 'goalies';
    if (!goalie && !SKATERS.has(group.name)) continue;
    for (const row of group.athletes || []) {
      if (!row.athlete?.id || seen.has(row.athlete.id)) continue;
      seen.add(row.athlete.id);
      const v = Object.fromEntries((group.keys || []).map((k, i) => [k, row.stats?.[i]])), goals = number(v.goals), assists = number(v.assists), dressed = !row.athlete.scratched && !row.scratched && Boolean(row.stats?.length);
      people.push({ id: String(row.athlete.id), name: row.athlete.displayName, team: clubCode(side.team?.abbreviation), pos: row.athlete.position?.abbreviation || '', head: picture(row.athlete.headshot?.href), goalie, dressed, goals, assists,
        points: goals === null || assists === null ? null : goals + assists, shots: number(v.shotsTotal), ice: v.timeOnIce || '', saves: number(v.saves), faced: number(v.shotsAgainst) });
    }
  }
  const events = [], scoring = [], used = new Set();
  let elapsed = 0;
  for (const p of data.plays || []) {
    if (used.has(p.id)) continue;
    used.add(p.id);
    const period = Number(p.period?.number), left = seconds(p.clock?.displayValue);
    if (!(period >= 1 && period <= 12) || left === null || /shootout/i.test(p.period?.displayValue || '')) continue;
    const time = (period - 1) * 1200 + left;            // ESPN's play clock counts up within a period
    elapsed = Math.max(elapsed, time);
    const kind = p.type?.text || '', team = String(p.team?.id) === game.away.id ? 'away' : String(p.team?.id) === game.home.id ? 'home' : null;
    if (!team || !/^(shot|goal)$/i.test(kind)) continue;
    events.push({ time, team, goal: /goal/i.test(kind) });
    if (/goal/i.test(kind)) scoring.push({ time, team, period, clock: p.clock.displayValue, text: p.text || '', score: `${p.awayScore}-${p.homeScore}` });
  }
  const totals = Object.fromEntries((data.boxscore?.teams || []).map((t) => [clubCode(t.team?.abbreviation), Object.fromEntries((t.statistics || []).map((s) => [s.name, s.displayValue]))]));
  return { game, people, totals, events: events.sort((a, b) => a.time - b.time), scoring: scoring.sort((a, b) => a.time - b.time), elapsed, readAt: Date.now() };
}
export const summary = (id) => espn(`summary?event=${encodeURIComponent(id)}`, 'Box scores', (data) => parseSummary(data, id));

/** Clock facts for conditioning. Null when the feed cannot say how much time is left. */
export function progress(game) {
  if (game.state !== 'live' || game.away.score === null || game.home.score === null) return null;
  const p = game.period;
  if (!(p >= 1)) return null;
  if (p > 3) return p === 4 && game.clock !== null && game.away.score === game.home.score ? { elapsed: 3600, overtime: game.paused ? 300 : Math.min(300, game.clock) } : null;
  const left = game.paused ? (/end/i.test(game.detail) || game.clock === 0 ? 0 : game.clock ?? 0) : game.clock;
  if (left === null || left > 1200) return null;
  return { elapsed: p * 1200 - left, overtime: null };
}
