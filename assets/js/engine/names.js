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
  const exact = new Map(), loose = new Map();
  const add = (map, key, player) => map.set(key, [...(map.get(key) || []), player]);
  for (const p of players) { add(exact, `${p.team}/${cleanName(p.name)}`, p); add(loose, `${p.team}/${nick(p.name)}`, p); }
  return {
    /** Returns { player } or { problem: 'ambiguous' | 'unknown' }. Position only breaks a tie. */
    find(name, team, position = '') {
      let found = exact.get(`${team}/${cleanName(name)}`) || loose.get(`${team}/${nick(name)}`) || [];
      if (found.length > 1 && position) found = found.filter((p) => (p.pos === 'D') === (position.toUpperCase().startsWith('D')));
      if (found.length === 1) return { player: found[0] };
      return { problem: found.length ? 'ambiguous' : 'unknown' };
    },
  };
}
