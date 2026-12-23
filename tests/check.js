// Checks on the files themselves: syntax, page security policy, module list, colour contrast, sizes and links. No browser needed.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), read = (p) => readFileSync(join(ROOT, p), 'utf8'), faults = [];
const walk = (dir, end) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), end) : e.name.endsWith(end) ? [join(dir, e.name)] : []));
const check = (ok, message) => { if (!ok) faults.push(message); };
const app = walk('assets/js', '.js'), pages = ['index.html', 'game.html'], css = read('assets/app.css'), html = Object.fromEntries(pages.map((p) => [p, read(p)]));

for (const file of [...app, ...walk('tests', '.js')]) try { execFileSync(process.execPath, ['--check', join(ROOT, file)], { stdio: 'pipe' }); } catch (e) { faults.push(`${file}: ${e.stderr}`); }

// Safe pages
const HOSTS = ['https://site.web.api.espn.com', 'https://site.api.espn.com', 'https://gateway.polymarket.us'];
const policy = (name, part) => html[name].match(new RegExp(`${part} ([^;"]*)`))?.[1].trim().split(/\s+/) || [];
for (const page of pages) {
  check(/http-equiv="Content-Security-Policy"/.test(html[page]), `${page}: no security policy`); check(!/unsafe-|data:|\*/.test(html[page].match(/Content-Security-Policy" content="([^"]*)/)?.[1] || '*'), `${page}: loose security policy`);
  check(policy(page, 'default-src').join() === "'none'", `${page}: default-src must be 'none'`); check(!/<script(?![^>]*\bsrc=)/.test(html[page]) && !/<style|\sstyle=|\son[a-z]+=/.test(html[page]), `${page}: inline script or style`); check(!/(?:src|href)="(?:https?:)?\/\/(?!www\.|moneypuck)/i.test(html[page].replace(/<a [^>]*>/g, '')), `${page}: loads something from another site`);
}
check(policy('index.html', 'connect-src').slice(1).sort().join() === [...HOSTS].sort().join(), 'index.html: connect-src does not match the providers in use');
const used = new Set(app.flatMap((f) => [...read(f).matchAll(/https:\/\/[a-z0-9.-]+/g)].map((m) => m[0]))); for (const host of HOSTS) check(used.has(host), `${host} is allowed but never used`);
for (const file of app) {
  const code = read(file).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
  check(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|srcdoc/.test(code), `${file}: writes markup or code from text`); check(!/setAttribute\('style'/.test(code), `${file}: inline style attribute`);
  check(!/(api[_-]?key|secret|bearer|token)\s*[:=]\s*['"][^'"]{8,}/i.test(code), `${file}: looks like it holds a key`);
  for (const [, path] of code.matchAll(/(?:from|import)\s*\(?'(\.[^']+)'/g)) check(existsSync(join(ROOT, dirname(file), path)), `${file}: imports missing ${path}`);
}

// Every page the site would serve must be one of the checked pages
const served = execFileSync('git', ['ls-files', '*.html', '*.htm', '*.xhtml'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); check(served.sort().join() === [...pages].sort().join(), `unchecked page: ${served.filter((p) => !pages.includes(p))}`);

// Every module is preloaded once, and nothing else is
const modules = app.filter((f) => !/theme\.js|forward\.js/.test(f)).sort(), listed = [...html['index.html'].matchAll(/modulepreload" href="([^"]+)"/g)].map((m) => m[1]).sort();
check(modules.join() === listed.join(), `index.html: preload list differs: ${[...modules.filter((m) => !listed.includes(m)), ...listed.filter((m) => !modules.includes(m))]}`);
const reached = new Set(), follow = (f) => { if (reached.has(f)) return; reached.add(f); for (const [, p] of read(f).matchAll(/(?:from|import)\s*\(?'(\.[^']+)'/g)) follow(relative(ROOT, resolve(ROOT, dirname(f), p))); };
follow('assets/js/main.js'); for (const m of modules) check(reached.has(m), `${m}: never used`);
for (const page of pages) for (const [, path] of html[page].matchAll(/(?:src|href)="(?!https?:|#)([^"#?]+)/g)) check(existsSync(join(ROOT, path)), `${page}: missing ${path}`);
for (const font of readdirSync(join(ROOT, 'assets')).filter((f) => f.endsWith('.woff'))) check(existsSync(join(ROOT, 'assets', font.replace('.woff', '-OFL.txt'))), `${font}: licence missing`);

// Colour contrast, from the stylesheet's own values (WCAG 2.2: 4.5 for text, 3 for control edges)
const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tokens = (block) => Object.fromEntries([...block.matchAll(/--([a-z]+):\s*(#[0-9a-f]{3,6})\b/g)].map((m) => [m[1], m[2].length === 4 ? `#${[...m[2].slice(1)].map((c) => c + c).join('')}` : m[2]])), blocks = [...css.matchAll(/\{([^{}]*--ice:[^{}]*)\}/g)].map((m) => tokens(m[1])), table = [];
check(blocks.length >= 2, 'app.css: expected light and dark colours');
const themes = { light: blocks[0], dark: { ...blocks[0], ...blocks[1] } }; for (const extra of blocks.slice(2)) check(JSON.stringify({ ...blocks[0], ...extra }) === JSON.stringify(themes.dark), 'app.css: the two dark colour sets differ');
for (const [theme, t] of Object.entries(themes)) for (const ground of ['ice', 'sheet', 'sunk', 'wash']) for (const ink of ['ink', 'soft', 'model', 'market', 'good', 'warn', 'control']) {
  const need = ink === 'control' ? 3 : 4.5, got = contrast(t[ink], t[ground]); if (ink === 'control' && ground === 'wash') continue; table.push({ theme, ink, ground, got: Number(got.toFixed(2)) }); check(got >= need, `${theme} ${ink} on ${ground}: ${got.toFixed(2)}`);
}

for (const [theme, t] of Object.entries(themes)) check(contrast(t.warn, t.warnwash) >= 4.5, `${theme} warn on warnwash`);

// Sizes and data
const kb = (p) => statSync(join(ROOT, p)).size / 1024; check(kb('data/forecast/model.json') < 300, 'model.json is over 300 KB'); check(kb('data/forecast/validation.json') < 250, 'validation.json is over 250 KB');
const model = JSON.parse(read('data/forecast/model.json')), evidence = JSON.parse(read('data/forecast/validation.json')); check(model.players.length > 600 && new Set(model.players.map((p) => p.id)).size === model.players.length, 'model.json: players missing or repeated'); check(model.players.every((p) => /^\p{L}[\p{L} .'-]{1,39}$/u.test(p.name)), 'model.json: a name is not a name'); check(model.coef.level.every((v) => v >= 0.8 && v <= 1.25), 'model.json: scoring level is implausible'); check(Object.keys(model.clubs).length === 32 && Object.keys(model.clubs).every((c) => /^[A-Z]{3}$/.test(c)), 'model.json: clubs are wrong');
check(Boolean(evidence.holdout), 'validation.json: no holdout results');

// Links between documents
for (const file of ['README.md', ...walk('docs', '.md')]) for (const [, path] of read(file).matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) check(existsSync(join(ROOT, dirname(file), path)), `${file}: broken link ${path}`);

if (process.argv.includes('--table')) console.log(table.map((r) => `${r.theme} ${r.ink} on ${r.ground}: ${r.got}`).join('\n'));
if (faults.length) { console.error(faults.join('\n')); process.exit(1); } console.log(`Files checked: ${app.length} scripts, ${pages.length} pages, ${table.length} colour pairs (lowest text contrast ${Math.min(...table.filter((r) => r.ink !== 'control').map((r) => r.got))}).`);
