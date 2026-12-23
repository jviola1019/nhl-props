// Small SVG charts. Every chart has a text alternative and sits next to a table of the same numbers.
import { h } from './dom.js';

/** Draw at the size it will be read, so labels stay legible on phones. */
const small = () => innerWidth < 700;
const frame = (w, ht, label, ...kids) => h('svg', { viewBox: `0 0 ${w} ${ht}`, class: 'chart', role: 'img', 'aria-label': label }, ...kids);
const text = (x, y, value, anchor = 'middle', cls = 'tick') => h('text', { x, y, 'text-anchor': anchor, class: cls }, value);
const line = (x1, y1, x2, y2, cls) => h('line', { x1, y1, x2, y2, class: cls });
const wrap = (chart, title, more) => h('figure', { class: 'figure' }, h('figcaption', {}, title), chart, more);

/** Predicted against observed. Filled dots with intervals are the new model, hollow rings the original. */
export function reliability(points, original, title) {
  const top = Math.min(1, Math.ceil(10 * Math.max(...points.map((p) => Math.max(p.predicted, p.high)), ...(original || []).map((p) => Math.max(p.predicted, p.high)))) / 10), W = small() ? 340 : 440, H = small() ? 290 : 330, L = 46, B = 42;
  const x = (v) => L + (v / top) * (W - L - 12), y = (v) => H - B - (v / top) * (H - B - 12), gap = top <= 0.2 ? 0.05 : top <= 0.5 ? 0.1 : 0.2, ticks = Array.from({ length: Math.floor(top / gap + 1e-9) + 1 }, (_, i) => i * gap);
  const p = (v) => `${Math.round(100 * v)}%`;
  return wrap(frame(W, H, `${title}. Observed against forecast rate. Dots near the diagonal are well calibrated.`,
    ticks.map((t) => [line(L, y(t), W - 12, y(t), 'grid'), text(L - 7, y(t) + 4, p(t), 'end'), text(x(t), H - B + 17, p(t))]), line(x(0), y(0), x(top), y(top), 'ideal'),
    (original || []).map((d) => h('circle', { cx: x(d.predicted), cy: y(d.observed), r: 5, class: 'ring', 'data-tip': `Original model: said ${p(d.predicted)}, happened ${p(d.observed)}, ${d.n} player games` })),
    points.map((d) => [line(x(d.predicted), y(d.low), x(d.predicted), y(d.high), 'whisker'), h('circle', { cx: x(d.predicted), cy: y(d.observed), r: 5, class: 'dot', 'data-tip': `New model: said ${p(d.predicted)}, happened ${p(d.observed)}, ${d.n} player games` })]),
    text(L + (W - L) / 2, H - 6, 'Forecast', 'middle', 'axis'), h('text', { x: 12, y: H / 2 - 10, class: 'axis', 'text-anchor': 'middle', transform: `rotate(-90 12 ${H / 2 - 10})` }, 'Happened')), title,
    h('p', { class: 'legend' }, h('span', { class: 'swatch dot' }), 'New model, 95% interval', original ? [h('span', { class: 'swatch ring' }), 'Original model'] : null, h('span', { class: 'swatch ideal' }), 'Perfect'));
}

/** Horizontal intervals around zero. `rows`: { name, value, low, high, tip }. */
export function intervals(rows, { title, unit = '', left = '', right = '', digits = 1, half = false }) {
  const W = small() ? 340 : half ? 460 : 600, L = small() ? 134 : half ? 146 : 170, R = 14, step = 27, H = rows.length * step + 50, low = Math.min(0, ...rows.map((r) => r.low)), high = Math.max(0, ...rows.map((r) => r.high)), span = (high - low) * 1.06 || 1, x = (v) => L + ((v - low) / span) * (W - L - R);
  const raw = span / 5, mag = 10 ** Math.floor(Math.log10(raw)), gap = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((g) => g >= raw), ticks = [];
  for (let t = Math.ceil(low / gap) * gap; t <= high + 1e-12; t += gap) ticks.push(Math.abs(t) < 1e-12 ? 0 : t);
  return wrap(frame(W, H, `${title}. ${left} ${right}`, ticks.map((t) => [line(x(t), 8, x(t), H - 40, t === 0 ? 'zero' : 'grid'), text(x(t), H - 24, `${Number(t.toFixed(6))}${unit}`)]),
    rows.map((r, i) => { const y = 20 + i * step; return h('g', { 'data-tip': r.tip || `${r.name}: ${r.value.toFixed(digits)}${unit}, 95% interval ${r.low.toFixed(digits)} to ${r.high.toFixed(digits)}` }, h('rect', { x: 0, y: y - step / 2, width: W, height: step, class: 'hit' }), text(L - 10, y + 4, r.name, 'end', 'label'), line(x(r.low), y, x(r.high), y, 'whisker'), h('circle', { cx: x(r.value), cy: y, r: 5, class: 'dot' })); }),
    left ? text(small() ? 0 : L, H - 6, left, 'start', 'axis') : null, right ? text(W - R, H - 6, right, 'end', 'axis') : null), title);
}

/** Actual counts as bars, forecast as a line, one mark per game. */
export function form(games, title) {
  const W = small() ? 340 : 640, H = 210, L = small() ? 20 : 34, B = 34, top = Math.max(3, ...games.map((g) => g.actual), Math.ceil(Math.max(...games.map((g) => g.expected)))), step = (W - L - 8) / games.length, x = (i) => L + step * (i + 0.5), y = (v) => H - B - (v / top) * (H - B - 12);
  const bar = Math.min(22, step - 2), every = Math.ceil(games.length / (small() ? 5 : 8));
  return wrap(frame(W, H, `${title}. Bars are points scored, the line is the forecast made before each game.`, Array.from({ length: top + 1 }, (_, v) => [line(L, y(v), W - 8, y(v), 'grid'), text(L - 8, y(v) + 4, String(v), 'end')]),
    games.map((g, i) => [h('rect', { x: x(i) - bar / 2, y: y(g.actual), width: bar, height: Math.max(0, y(0) - y(g.actual)), rx: g.actual ? 3 : 0, class: 'bar' }), i % every === 0 ? text(x(i), H - 14, g.label) : null]),
    h('polyline', { points: games.map((g, i) => `${x(i).toFixed(1)},${y(g.expected).toFixed(1)}`).join(' '), class: 'trend' }),
    games.map((g, i) => h('rect', { x: x(i) - step / 2, y: 0, width: step, height: H - B, class: 'hit', 'data-tip': `${g.tip}: ${g.actual} scored, ${g.expected.toFixed(2)} forecast` }))), title,
    h('p', { class: 'legend' }, h('span', { class: 'swatch bar' }), 'Points scored', h('span', { class: 'swatch trend' }), 'Forecast before the game'));
}

/** Cumulative shots on goal by club, with goals marked. */
export function flow(events, away, home, elapsed) {
  const W = small() ? 340 : 640, H = 240, L = small() ? 24 : 34, B = 34, end = Math.max(3600, Math.ceil(elapsed / 1200) * 1200), series = { away: [[0, 0]], home: [[0, 0]] }, goals = [];
  for (const e of events) { const s = series[e.team], n = s[s.length - 1][1] + 1; s.push([e.time, n]); if (e.goal) goals.push({ ...e, n }); }
  const top = Math.max(10, Math.ceil(Math.max(series.away.length, series.home.length) / 10) * 10), x = (t) => L + (t / end) * (W - L - 40), y = (n) => H - B - (n / top) * (H - B - 12);
  const path = (s) => s.map(([t, n], i) => (i ? `H${x(t).toFixed(1)}V${y(n).toFixed(1)}` : `M${x(0)} ${y(0)}`)).join('') + `H${x(Math.max(elapsed, s[s.length - 1][0])).toFixed(1)}`, total = (s) => s[s.length - 1][1];
  let gap = y(total(series.away)) - y(total(series.home)); const push = Math.abs(gap) < 15 ? (15 - Math.abs(gap)) / 2 : 0, up = gap <= 0 ? -push : push;
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
  return wrap(frame(W, H, `Shots on goal so far: ${away} ${total(series.away)}, ${home} ${total(series.home)}`, [0, 0.5, 1].map((f) => [line(L, y(f * top), W - 40, y(f * top), 'grid'), text(L - 8, y(f * top) + 4, String(f * top), 'end')]),
    Array.from({ length: end / 1200 }, (_, i) => [i ? line(x(i * 1200), 12, x(i * 1200), H - B, 'grid') : null, text(x(i * 1200 + 600), H - 14, i < 3 ? `Period ${i + 1}` : 'Overtime')]),
    h('path', { d: path(series.away), class: 'away' }), h('path', { d: path(series.home), class: 'home' }), goals.map((g) => h('circle', { cx: x(g.time), cy: y(g.n), r: 5, class: `goal ${g.team}`, 'data-tip': `${g.team === 'away' ? away : home} goal at ${clock(g.time)}, shot ${g.n}` })),
    text(W - 36, y(total(series.away)) + 4 + up, away, 'start', 'label'), text(W - 36, y(total(series.home)) + 4 - up, home, 'start', 'label')), 'Shots on goal over the game',
    h('p', { class: 'legend' }, h('span', { class: 'swatch away' }), away, h('span', { class: 'swatch home' }), home, h('span', { class: 'swatch goal' }), 'Goal'));
}
