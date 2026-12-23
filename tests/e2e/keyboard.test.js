// Using the board without a mouse.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, open, serve } from './world.js';
import { stage } from './stage.js';

let browser, site;
before(async () => { site = await serve(); browser = await chromium.launch(); });
after(async () => { await browser.close(); site.close(); });
const focus = (page) => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), s = getComputedStyle(e); return { text: (e.textContent || e.value || '').trim().slice(0, 40), id: e.id, tag: e.tagName, ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2, top: r.top, bottom: r.bottom, left: r.left, right: r.right, act: e.dataset.act }; });

describe('Keyboard', { concurrency: 4 }, () => {
  test('The first stop skips to the content, and the next sections follow in reading order', async () => {
    const page = await open(browser, site.url, stage()); await page.keyboard.press('Tab'); assert.equal((await focus(page)).text, 'Skip to content'); await page.keyboard.press('Enter'); assert.equal((await focus(page)).id, 'view'); assert.ok(!page.url().includes('#view'));
    await page.keyboard.press('Tab'); assert.equal((await focus(page)).text, 'Next game day'); await page.context().close();
  });
  for (const width of [390, 1280]) test(`Every stop on the props page is visible and shows a focus ring at ${width} pixels`, async () => {
    const page = await open(browser, site.url, stage(), '#/props', { viewport: { width, height: 860 } }), stops = new Set();
    for (let i = 0; i < 45; i++) { await page.keyboard.press('Tab'); const f = await focus(page); if (f.tag === 'BODY') break; stops.add(f.text); if (f.id === 'view') continue; assert.ok(f.ring, `ring on ${f.text}`); assert.ok(f.bottom > 0 && f.top < 860, `on screen: ${f.text}`);
      const covered = await page.evaluate(() => { const e = document.activeElement; if (e.closest('.boards, .bench, .skip')) return false; const r = e.getBoundingClientRect(), hit = document.elementFromPoint(Math.min(innerWidth - 2, Math.max(1, r.left + Math.min(r.width, 40) / 2)), r.top + r.height / 2); return Boolean(hit?.closest('.boards, .bench')); }); assert.ok(!covered, `hidden behind a bar: ${f.text}`); }
    assert.ok(stops.size > 20); await page.context().close();
  });
  test('Sort, open details, save and filter from the keyboard', async () => {
    const page = await open(browser, site.url, stage(), '#/props'); await page.pass(1000); await page.locator('th.c-model button').focus(); await page.keyboard.press('Enter'); await page.settle(); assert.equal(await page.locator('th.c-model').getAttribute('aria-sort'), 'descending'); assert.equal((await focus(page)).text, 'Model', 'focus stays on the control');
    await page.locator('.prop').first().focus(); await page.keyboard.press('Space'); await page.settle(); assert.equal(await page.locator('.board .more').count(), 1); await page.keyboard.press('Enter'); await page.settle(); assert.equal(await page.locator('.board .more').count(), 0);
    await page.locator('.save').first().focus(); await page.keyboard.press('Enter'); await page.settle(); assert.equal((await focus(page)).text, 'Saved'); assert.equal(await page.locator('#say').innerText(), 'Saved to your watchlist.');
    await page.context().close();
  });
  test('Moving to a new page puts focus on its heading and names it in the title', async () => {
    const page = await open(browser, site.url, stage()); await page.locator('.boards a', { hasText: 'Players' }).focus(); await page.keyboard.press('Enter'); await page.settle(); const f = await focus(page); assert.equal(f.tag, 'H1'); assert.equal(f.text, 'Players'); assert.equal(await page.title(), 'Players | Icewire'); await page.context().close();
  });
  test('Chart facts are also in a table, and price strips have a text reading', async () => {
    const page = await open(browser, site.url, stage(), '#/props'); assert.match(await page.locator('.strip').first().getAttribute('aria-label'), /Model .*range .* to /); await page.visit('#/lab'); await page.pass(1000);
    for (const chart of await page.locator('.figure').all()) { assert.ok((await chart.locator('svg').getAttribute('aria-label')).length > 20); assert.ok(await chart.evaluate((el) => Boolean(el.closest('.sheet').querySelector('table')))); } assert.ok(await page.locator('.figure').count() >= 3); await page.context().close();
  });
});
