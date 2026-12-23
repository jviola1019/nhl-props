// Every page at every supported width, in both themes, plus automated accessibility rules.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, open, serve } from './world.js';
import { PAGES, STORED, stage } from './stage.js';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let browser, site;
before(async () => { site = await serve(); browser = await chromium.launch(); });
after(async () => { await browser.close(); site.close(); });

describe('Layout', { concurrency: 5 }, () => {
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) test(`Fits ${width} pixels wide`, async () => {
    const page = await open(browser, site.url, stage(), '', { viewport: { width, height: 860 }, storage: STORED, hasTouch: width < 800 }), faults = [];
    for (const [name, hash] of Object.entries(PAGES)) {
      await page.visit(hash);
      faults.push(...await page.evaluate((where) => {
        const out = [], wide = document.documentElement.scrollWidth - innerWidth, seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
        if (wide > 0) out.push(`${where}: page is ${wide}px too wide`);
        const inScroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true; return false; };
        for (const el of document.querySelectorAll('button, select, input, summary, nav a, .tabs a, .menu a')) { const r = el.getBoundingClientRect(); if (seen(el) && !el.closest('label') && (r.width < 24 || r.height < 24)) out.push(`${where}: small target ${el.textContent.slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`); }
        for (const el of document.querySelectorAll('#view :is(h1,h2,h3,p,b,button,dd,dt,label,.name,.sub,.tag)')) { const r = el.getBoundingClientRect(); if (seen(el) && !el.closest('.sr') && !inScroller(el) && (r.right > innerWidth + 1 || r.left < -1)) out.push(`${where}: off screen ${el.textContent.slice(0, 30)}`); }
        for (const el of document.querySelectorAll('.boards a, .bench a, button')) if (seen(el) && el.scrollWidth > el.clientWidth + 1) out.push(`${where}: clipped ${el.textContent.slice(0, 20)}`);
        for (const t of document.querySelectorAll('.chart text')) { const size = t.getBoundingClientRect().height; if (seen(t) && !t.getAttribute('transform') && size < 11) out.push(`${where}: chart label ${size.toFixed(1)}px`); }
        return [...new Set(out)];
      }, name));
    }
    assert.deepEqual(faults, []); assert.deepEqual(page.errors, []); await page.context().close();
  });
  for (const [colorScheme, width] of [['light', 390], ['dark', 390], ['light', 1280], ['dark', 1280]]) test(`Automated accessibility rules, ${colorScheme}, ${width} pixels`, async () => {
    const page = await open(browser, site.url, stage(), '', { viewport: { width, height: 860 }, colorScheme, storage: STORED }), faults = [];
    await page.evaluate(axe);
    for (const [name, hash] of Object.entries(PAGES)) {
      await page.visit(hash); if (name === 'props') { await page.locator('.prop').first().click(); await page.settle(); }
      const run = page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }).then((r) => ({ checked: r.passes.length, bad: r.violations.map((v) => `${v.id}: ${v.nodes.length} x ${v.nodes[0].html.slice(0, 120)} ${v.nodes[0].any?.[0]?.message || ''}`) })));
      let done = false; run.finally(() => { done = true; }); while (!done) { await page.clock.runFor(100); await new Promise((r) => setTimeout(r, 10)); }          // the rules engine waits on timers
      const { checked, bad } = await run; assert.ok(checked > 15, `${name} was really checked`); faults.push(...bad.map((b) => `${name}: ${b}`));
    }
    assert.deepEqual(faults, []); await page.context().close();
  });
  test('Text can grow to 200% and spacing can widen without losing content', async () => {
    const page = await open(browser, site.url, stage(), '', { viewport: { width: 640, height: 860 }, storage: STORED }), faults = [];
    await page.evaluate(() => { const s = document.styleSheets[0]; s.insertRule('html{font-size:200%}', s.cssRules.length); s.insertRule('*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}', s.cssRules.length); });
    for (const [name, hash] of Object.entries(PAGES)) { await page.visit(hash); const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) faults.push(`${name} ${wide}px`); }
    assert.deepEqual(faults, []); await page.context().close();
  });
});
