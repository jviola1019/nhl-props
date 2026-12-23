// Price arithmetic. Probabilities and contract prices are fractions of one dollar.

const valid = (p) => Number.isFinite(p) && p > 0 && p < 1;

/** Fair American odds for a probability, always in parentheses with a sign: (-110), (+400). */
export function american(p) {
  if (!valid(p)) return '';
  const value = p > 0.5 ? -Math.round((100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p);
  return `(${value > 0 ? '+' : ''}${value})`;
}

/** Break-even probability of American odds. Accepts "(-110)", "-110", "+120", "EVEN". */
export function fromAmerican(text) {
  const clean = String(text).replace(/[()\s]/g, '').replace(/^even$/i, '+100').replace('−', '-');
  if (!/^[+-]?\d+$/.test(clean)) return null;
  const odds = Number(clean);
  if (Math.abs(odds) < 100) return null;
  return odds < 0 ? -odds / (-odds + 100) : 100 / (odds + 100);
}

export const decimal = (p) => (valid(p) ? 1 / p : null);

/** Show a price in the reader's chosen format. */
export function show(p, format = 'american') {
  if (!valid(p)) return '';
  if (format === 'decimal') return (1 / p).toFixed(2);
  if (format === 'cents') return `${(100 * p).toFixed(1).replace(/\.0$/, '')}¢`;
  return american(p);
}

function halfEven(cents) {
  const floor = Math.floor(cents + 1e-9), rest = cents - floor;
  if (Math.abs(rest - 0.5) < 1e-7) return floor % 2 ? floor + 1 : floor;
  return Math.round(cents);
}

/** Polymarket US taker fee for one fill: rate × contracts × p × (1 − p), rounded half-even to a cent. */
export function takerFee(price, contracts, rate) {
  if (!valid(price) || !(contracts > 0) || !(rate >= 0)) return 0;
  return halfEven(100 * rate * contracts * price * (1 - price)) / 100;
}

/** What one contract costs including its share of the fee. */
export const costOf = (price, contracts, rate) => price + takerFee(price, contracts, rate) / contracts;

/** Expected profit per dollar staked: p × decimal odds − 1, using the all-in cost as the stake. */
export const expectedValue = (p, cost) => p / cost - 1;

/** Remove the margin from a two-way price. Returns the first side's probability. */
export function noVig(a, b, method = 'proportional') {
  if (!valid(a) || !valid(b)) return null;
  const total = a + b;
  if (method === 'additive') { const p = a - (total - 1) / 2; return valid(p) ? p : null; }
  if (method === 'power') {
    let low = 0.01, high = 100;
    for (let i = 0; i < 80; i++) { const k = (low + high) / 2; if (a ** k + b ** k > 1) low = k; else high = k; }
    return a ** low;
  }
  return a / total;
}

/** Highest whole-cent price that still breaks even at probability p after fees. */
export function breakEvenPrice(p, contracts, rate) {
  for (let cents = 99; cents >= 1; cents--) if (costOf(cents / 100, contracts, rate) <= p + 1e-9) return cents / 100;
  return 0;
}
