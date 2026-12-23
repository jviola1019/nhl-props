// Loading and interaction speed on a slowed-down phone and on a desktop, checked against budgets. Real clock, pretend providers.
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, reply, ROOT, serve } from './world.js';
import { stage } from './stage.js';

const BUDGET = { lcp: 2500, inp: 200, cls: 0.1, scriptKB: 60, totalKB: 230 }, RUNS = Number(process.env.RUNS || 3);
const watch = () => { window.speed = { lcp: 0, cls: 0, inp: 0, slow: '' }; new PerformanceObserver((l) => { for (const e of l.getEntries()) speed.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  let start = 0, last = 0, sum = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { if (e.startTime - last > 1000 || e.startTime - start > 5000) { sum = 0; start = e.startTime; } last = e.startTime; sum += e.value; speed.cls = Math.max(speed.cls, sum); } }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId && e.duration > speed.inp) { speed.inp = e.duration; speed.slow = `${e.name} ${e.target?.textContent?.slice(0, 20) || ''}`; } }).observe({ type: 'event', durationThreshold: 16, buffered: true }); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const site = await serve(), browser = await chromium.launch(), report = {};
async function once(name, viewport, slow) {
  const w = stage(); w.now = Date.now(); const shift = w.now - w.games[0].start - 3600000; for (const g of w.games) g.start += shift; w.calendar = [...new Set(w.games.map((g) => new Date(g.start - 5 * 3600000).toISOString().slice(0, 10)))]; w.delay = 80;
  const context = await browser.newContext({ viewport, hasTouch: slow }); await context.addInitScript(watch); const page = await context.newPage(), wire = await context.newCDPSession(page); let bytes = 0, requests = 0;
  await wire.send('Network.enable'); wire.on('Network.requestWillBeSent', (e) => { if (e.request.url.startsWith(site.url)) requests++; });
  if (slow) { await wire.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 }); await wire.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  await context.route((u) => !u.href.startsWith(site.url), reply(w)); await page.goto(site.url); await wait(slow ? 6000 : 3500);
  const load = await page.evaluate(() => ({ ...speed })); await page.evaluate(() => { speed.inp = 0; }); bytes = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.startsWith(location.origin)).map((e) => new URL(e.name).pathname));
  await page.locator(slow ? '.bench a' : '.boards nav a').nth(1).click(); await wait(1200);
  await page.locator('th button, .moreFilters').locator('visible=true').first().click(); await wait(400); await page.locator('[data-set=q]').click(); await page.keyboard.type('a', { delay: 60 }); await wait(500); await page.locator('.prop').first().click(); await wait(400); await page.locator('.save').first().click(); await wait(500); await page.locator(slow ? '.bench a' : '.boards nav a').nth(2).click(); await wait(600);
  const after = await page.evaluate(() => ({ ...speed })); await context.close();
  const size = (test) => [...new Set(bytes)].filter(test).reduce((n, p) => { const raw = readFileSync(join(ROOT, decodeURIComponent(p) === '/' ? 'index.html' : decodeURIComponent(p))); return n + (/\.woff$/.test(p) ? raw.length : gzipSync(raw).length); }, 0) / 1024;
  (report[name] ||= []).push({ lcp: load.lcp, cls: after.cls, inp: after.inp, slow: after.slow, scriptKB: size((p) => p.endsWith('.js')), totalKB: size(() => true) + gzipSync(readFileSync(join(ROOT, 'index.html'))).length / 1024, requests });
}
for (let i = 0; i < RUNS; i++) { await once('phone', { width: 390, height: 844 }, true); await once('desktop', { width: 1440, height: 900 }, false); }
await browser.close(); site.close();
let failed = false;
for (const [name, runs] of Object.entries(report)) { const m = Object.fromEntries(['lcp', 'cls', 'inp', 'scriptKB', 'totalKB', 'requests'].map((k) => [k, Number(middle(runs.map((r) => r[k])).toFixed(k === 'cls' ? 4 : 1))])); const over = Object.keys(BUDGET).filter((k) => m[k] > BUDGET[k]); failed ||= over.length > 0; console.log(JSON.stringify({ where: name, runs: runs.length, median: m, worstInput: Math.max(...runs.map((r) => r.inp)), slowest: runs.map((r) => r.slow), over })); }
console.log(JSON.stringify({ budget: BUDGET })); process.exit(failed ? 1 : 0);
