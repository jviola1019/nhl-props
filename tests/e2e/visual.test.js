// Compare pages with approved pictures. To approve a deliberate change: UPDATE=1 node --test tests/e2e/visual.test.js, then look at the pictures.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { chromium, open, serve } from './world.js';
import { PAGES, STORED, stage } from './stage.js';

const HERE = new URL('./pictures/', import.meta.url), OUT = new URL('../../test-results/', import.meta.url), LIMIT = 0.01;
let browser, site;
// Fixed font settings draw the same letters on every machine.
before(async () => { site = await serve(); browser = await chromium.launch({ args: ['--font-render-hinting=none', '--disable-lcd-text', '--disable-font-subpixel-positioning', '--force-color-profile=srgb'] }); mkdirSync(HERE, { recursive: true }); mkdirSync(OUT, { recursive: true }); });
after(async () => { await browser.close(); site.close(); });

/** Share of pixels that differ by more than a rounding error, measured by the browser itself. */
const compare = (page, a, b) => page.evaluate(async ([x, y]) => {
  const pixels = async (data) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0); return g.getImageData(0, 0, image.width, image.height); };
  const [p, q] = await Promise.all([pixels(x), pixels(y)]); if (p.width !== q.width || p.height !== q.height) return 1;
  let bad = 0; for (let i = 0; i < p.data.length; i += 4) if (Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2])) > 48) bad++;
  return bad / (p.data.length / 4);
}, [a.toString('base64'), b.toString('base64')]);

describe('Pictures', { concurrency: 4 }, () => {
  for (const [name, width, colorScheme] of [['overview', 1280, 'light'], ['overview', 390, 'dark'], ['props', 1280, 'dark'], ['props', 390, 'light'], ['live', 1280, 'light'], ['flow', 390, 'light'], ['player', 1280, 'light'], ['lab', 390, 'light']]) test(`${name}, ${width} pixels, ${colorScheme}`, async () => {
    const page = await open(browser, site.url, stage(), PAGES[name], { viewport: { width, height: 860 }, colorScheme, storage: STORED }); await page.pass(4000); await page.addStyleTag({ url: `${site.url}tests/e2e/still.css` });
    const shot = await page.screenshot({ animations: 'disabled' }), file = new URL(`${name}-${width}-${colorScheme}.png`, HERE);
    if (process.env.UPDATE || !existsSync(file)) { assert.ok(process.env.UPDATE, `no approved picture for ${name}`); writeFileSync(file, shot); } else {
      const blank = await page.context().browser().newPage(), share = await compare(blank, readFileSync(file), shot); await blank.close(); if (share > LIMIT) writeFileSync(new URL(`${name}-${width}-${colorScheme}.png`, OUT), shot);
      assert.ok(share <= LIMIT, `${(100 * share).toFixed(2)}% of pixels changed; the new picture is in test-results`);
    }
    await page.context().close();
  });
});
