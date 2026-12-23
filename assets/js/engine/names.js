// Match people and clubs across providers. A name that fits two people is refused, never guessed.
const CODE = { TB: 'TBL', SJ: 'SJS', NJ: 'NJD', LA: 'LAK', UTAH: 'UTA', UTH: 'UTA', MON: 'MTL', WAS: 'WSH', NAS: 'NSH', VEG: 'VGK', VGS: 'VGK', CLS: 'CBJ', CLB: 'CBJ', CAL: 'CGY', NO: '' };
const MARKET = { TBL: ['tb', 'tbl'], SJS: ['sj', 'sjs'], NJD: ['nj', 'njd'], LAK: ['la', 'lak'], UTA: ['utah', 'uta'], MTL: ['mon', 'mtl'], WSH: ['was', 'wsh'], NSH: ['nas', 'nsh'], VGK: ['veg', 'vgk'], CBJ: ['cls', 'cbj'] };
const SHORT = [['matthew', 'matt', 'matty'], ['mitchell', 'mitch'], ['alexander', 'alexandre', 'alex', 'aleksander', 'alexei'], ['michael', 'mike', 'mikey'], ['nicholas', 'nick', 'nicolas', 'nicklaus'], ['joshua', 'josh'], ['zachary', 'zach', 'zack', 'zac'], ['christopher', 'chris'], ['daniel', 'dan', 'danny', 'danil'],
  ['thomas', 'tommy', 'tom'], ['joseph', 'joe', 'joey'], ['samuel', 'sam', 'sammy'], ['jonathan', 'jon', 'jonny', 'john', 'johnny'], ['anthony', 'tony'], ['william', 'will', 'billy', 'bill'], ['benjamin', 'ben'], ['jacob', 'jake', 'jakob'], ['patrick', 'pat'], ['maxwell', 'max', 'maxime', 'maxim'], ['timothy', 'tim'],
  ['cameron', 'cam'], ['evgenii', 'evgeny', 'evgeni', 'yevgeni'], ['yegor', 'egor'], ['artemi', 'artem', 'artyom'], ['vasily', 'vasili'], ['andrei', 'andrey'], ['nathan', 'nate'], ['gabriel', 'gabe'], ['robert', 'rob', 'robby', 'bobby'], ['philip', 'phillip', 'phil', 'filip'], ['frederick', 'freddy', 'frederic'], ['steven', 'stephen', 'steve']];
const GROUP = new Map(SHORT.flatMap((names, i) => names.map((name) => [name, `~${i}`])));

export const clubCode = (text) => { const code = String(text || '').toUpperCase(); return CODE[code] ?? code; };
export const marketCodes = (code) => MARKET[code] || [code.toLowerCase()];
export const plain = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/ß/g, 'ss').replace(/æ/gi, 'ae').toLowerCase();
export const cleanName = (text) => plain(text).replace(/\b(jr|sr|ii|iii)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
const split = (text) => { const words = plain(text).replace(/\b(jr|sr|ii|iii)\b\.?/g, '').replace(/[^a-z0-9\s-]/g, '').trim().split(/\s+/); return [words[0] || '', words.slice(1).join('').replace(/-/g, '')]; };
const nick = (text) => { const [first, last] = split(text); return `${GROUP.get(first) || first}|${last}`; };

/** Index a player list once, then look names up by club. */
export function directory(players) {
  const exact = new Map(), loose = new Map(), league = new Map();
  const add = (map, key, player) => map.set(key, [...(map.get(key) || []), player]);
  for (const p of players) { add(exact, `${p.team}/${cleanName(p.name)}`, p); add(loose, `${p.team}/${nick(p.name)}`, p); add(league, cleanName(p.name), p); }
  return {
    /** Returns { player } or { problem: 'ambiguous' | 'unknown' }. Position only breaks a tie. `moved` marks a player the forecast file still has at another club. */
    find(name, team, position = '') {
      let found = exact.get(`${team}/${cleanName(name)}`) || loose.get(`${team}/${nick(name)}`) || [];
      if (found.length > 1 && position) found = found.filter((p) => (p.pos === 'D') === (position.toUpperCase().startsWith('D')));
      if (found.length === 1) return { player: found[0] };
      if (!found.length && CLUBS[team]) { const all = league.get(cleanName(name)) || []; if (all.length === 1) return { player: all[0], moved: true }; }
      return { problem: found.length ? 'ambiguous' : 'unknown' };
    },
  };
}

export const CLUBS = { ANA: 'Anaheim Ducks', BOS: 'Boston Bruins', BUF: 'Buffalo Sabres', CAR: 'Carolina Hurricanes', CBJ: 'Columbus Blue Jackets', CGY: 'Calgary Flames', CHI: 'Chicago Blackhawks', COL: 'Colorado Avalanche', DAL: 'Dallas Stars', DET: 'Detroit Red Wings', EDM: 'Edmonton Oilers', FLA: 'Florida Panthers',
  LAK: 'Los Angeles Kings', MIN: 'Minnesota Wild', MTL: 'Montreal Canadiens', NJD: 'New Jersey Devils', NSH: 'Nashville Predators', NYI: 'New York Islanders', NYR: 'New York Rangers', OTT: 'Ottawa Senators', PHI: 'Philadelphia Flyers', PIT: 'Pittsburgh Penguins', SEA: 'Seattle Kraken', SJS: 'San Jose Sharks',
  STL: 'St. Louis Blues', TBL: 'Tampa Bay Lightning', TOR: 'Toronto Maple Leafs', UTA: 'Utah Mammoth', VAN: 'Vancouver Canucks', VGK: 'Vegas Golden Knights', WPG: 'Winnipeg Jets', WSH: 'Washington Capitals' };
const BY_NAME = new Map(Object.entries(CLUBS).flatMap(([code, name]) => [[cleanName(name), code]]).concat([['utahhockeyclub', 'UTA']]));
export const codeOf = (name) => BY_NAME.get(cleanName(name)) || '';
