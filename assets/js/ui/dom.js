// Safe element building and in-place updates. Text always goes in as text; no HTML strings are parsed anywhere.
const SVG = new Set(['svg', 'g', 'path', 'line', 'circle', 'rect', 'text', 'title', 'polyline']);

export function h(tag, props = {}, ...kids) {
  const node = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'vars') for (const [k, v] of Object.entries(value)) node.style.setProperty(`--${k}`, v);
    else if (name === 'data') for (const [k, v] of Object.entries(value)) { if (v !== null && v !== undefined) node.dataset[k] = v; }
    else if (name === 'key') node.dataset.key = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  add(node, kids);
  return node;
}
function add(node, kids) { for (const kid of kids) { if (Array.isArray(kid)) add(node, kid); else if (kid !== null && kid !== undefined && kid !== false) node.append(kid); } }

const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.dataset?.key || '') === (b.dataset?.key || '');

/** Make `from` look like `to` while keeping existing elements, so focus, scroll and open panels survive an update. */
export function morph(from, to) {
  if (!same(from, to)) { from.replaceWith(to); return to; }
  if (from.nodeType === 3) { if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue; return from; }
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name) && !(name === 'open' && from.nodeName === 'DETAILS')) from.removeAttribute(name);
  for (const { name, value } of to.attributes) {
    if (from.getAttribute(name) === value) continue;
    if (name === 'style') from.style.cssText = to.style.cssText; else from.setAttribute(name, value);
  }
  if ('value' in from && from !== document.activeElement && /^(INPUT|SELECT)$/.test(from.nodeName)) { if (from.type === 'checkbox') from.checked = to.hasAttribute('checked'); }
  children(from, to);
  if (from.nodeName === 'SELECT' && from !== document.activeElement) from.value = to.value;
  if (from.nodeName === 'INPUT' && from.type !== 'checkbox' && from !== document.activeElement) from.value = to.getAttribute('value') || '';
  return from;
}
function children(from, to) {
  const keyed = new Map([...from.children].filter((c) => c.dataset?.key).map((c) => [c.nodeName + c.dataset.key, c]));
  let at = from.firstChild;
  for (const want of [...to.childNodes]) {
    const key = want.dataset?.key;
    let have = key ? keyed.get(want.nodeName + key) : null;
    if (!key) { let probe = at; while (probe && !same(probe, want)) probe = probe.nextSibling; have = probe && !probe.dataset?.key ? probe : null; }
    if (have) {
      if (have === at) at = at.nextSibling; else from.insertBefore(have, at);
      morph(have, want);
    } else from.insertBefore(want, at);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}
export function update(root, next) {
  const focused = document.activeElement;
  children(root, h('div', {}, next));
  if (focused && focused !== document.body && focused.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
}
