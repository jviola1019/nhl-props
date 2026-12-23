// Polymarket US public gateway, read in the reader's own browser. Prices are shown, never stored on a server or redistributed.
import { cleanName, marketCodes } from '../engine/names.js';
import { dayKey } from '../engine/time.js';
import { getJSON, Missing } from './http.js';

const GATEWAY = 'https://gateway.polymarket.us/v1';
const FROM = 'Polymarket US prices';
const STAT = { hockey_player_goals: 'goals', hockey_player_assists: 'assists', hockey_player_points: 'points' };
const need = (ok) => { if (!ok) throw new Error('Unexpected market format'); };
const fraction = (v) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) && n > 0 && n < 1 ? n : null; };

export function slugs(game) {
  const day = dayKey(game.start);
  return marketCodes(game.away.code).flatMap((a) => marketCodes(game.home.code).map((h) => `nhl-${a}-${h}-${day}`));
}

/** Player contracts for a game. Returns null when the event is a different game. */
export function parseEvent(event, game, readAt) {
  need(event && typeof event.slug === 'string' && Array.isArray(event.markets));
  if (!slugs(game).includes(event.slug) || !(Math.abs(Date.parse(event.startTime) - game.start) < 3 * 3600000)) return null;
  const clubs = new Map();
  for (const t of event.teams || []) {
    const side = [game.away, game.home].find((s) => cleanName(s.name) === cleanName(t.safeName || t.name) || marketCodes(s.code).includes(String(t.abbreviation).toLowerCase()));
    if (side) clubs.set(t.id, side.code);
  }
  if (new Set(clubs.values()).size !== 2) return null;
  const closed = !event.active || event.ended || event.closed || event.archived, contracts = [];
  for (const m of event.markets) {
    const stat = Object.hasOwn(STAT, m.sportsMarketType) ? STAT[m.sportsMarketType] : null, line = Number(m.line), team = clubs.get(m.metadata?.teamId), name = m.metadata?.playerName;
    if (!stat || !team || typeof name !== 'string' || !name || name.length > 60 || !Number.isInteger(line) || line < 1 || line > 10 || !/^[a-z0-9-]+$/.test(m.slug) || m.hidden || m.archived) continue;
    const yes = m.marketSides?.find((s) => s.long === true), no = m.marketSides?.find((s) => s.long === false);
    if (yes?.description !== 'Yes' || no?.description !== 'No') continue;
    const open = !closed && !m.closed && m.active && m.status === 'MARKET_STATUS_OPEN' && yes.tradable !== false && no.tradable !== false;
    const bid = fraction(m.bestBidQuote?.value), ask = fraction(m.bestAskQuote?.value);
    const stated = m.feeCoefficient === null || m.feeCoefficient === '' ? NaN : Number(m.feeCoefficient), rate = stated >= 0 && stated < 1 ? stated : 0.11;      // an unstated fee is never treated as free
    const quote = (price) => ({ ask: price, size: 0, status: open ? 'open' : 'suspended', readAt, confirmed: false, rate });
    contracts.push({ slug: m.slug, game: game.id, stat, line, team, name, closed: Boolean(m.closed || closed), yes: quote(ask), no: quote(bid === null ? null : Number((1 - bid).toFixed(4))) });
  }
  return { contracts, total: event.markets.length, readAt };
}

/** The event slug uses unpredictable club codes, so each spelling is tried once and the hit is remembered. */
const known = new Map();
export async function contracts(game) {
  const tries = known.has(game.id) ? [known.get(game.id)] : slugs(game);
  for (const slug of tries) {
    try {
      const found = await getJSON(`${GATEWAY}/events/slug/${slug}`, { from: FROM, validate: (data) => parseEvent(data.event, game, Date.now()) });
      if (found) { known.set(game.id, slug); return found; }
    } catch (error) { if (!(error instanceof Missing)) throw error; }
  }
  return { contracts: [], total: 0, readAt: Date.now(), missing: true };
}

/** Best executable prices and sizes for both sides of one contract. */
export function parseBook(data, contract, readAt) {
  const book = data?.marketData;
  need(book && book.marketSlug === contract.slug && Array.isArray(book.bids ?? []) && Array.isArray(book.offers ?? []));
  const levels = (list) => (list || []).filter((l) => l.px?.currency === 'USD' && Number(l.qty) >= 1 && fraction(l.px.value) !== null).map((l) => ({ price: Number(l.px.value), size: Number(l.qty) }));
  const offer = levels(book.offers).sort((a, b) => a.price - b.price)[0], bid = levels(book.bids).sort((a, b) => b.price - a.price)[0];
  const status = book.state === 'MARKET_STATE_OPEN' ? 'open' : 'suspended', crossed = offer && bid && bid.price >= offer.price;
  const side = (price, size) => ({ ask: crossed ? null : price, size: size || 0, status, readAt, confirmed: true, changedAt: Date.parse(book.transactTime) || null, rate: contract.yes.rate });
  return { yes: side(offer?.price ?? null, offer?.size), no: side(bid ? Number((1 - bid.price).toFixed(4)) : null, bid?.size) };
}
export const book = (contract) => getJSON(`${GATEWAY}/markets/${encodeURIComponent(contract.slug)}/book`, { from: FROM, retries: 0, validate: (data) => parseBook(data, contract, Date.now()) });
