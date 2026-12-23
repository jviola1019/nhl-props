// One door for every request: timeout, de-duplication, backoff with jitter, and a health record per provider.
const active = new Map(), health = new Map();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function provider(name) {
  if (!health.has(name)) health.set(name, { name, ok: 0, failed: 0, streak: 0, lastOk: null, lastTry: null, latency: null, error: '', retryAt: 0 });
  return health.get(name);
}
export const providers = () => [...health.values()];
export class Paused extends Error {}
export class Missing extends Error {}

const FAULT = { TimeoutError: 'No reply in time', AbortError: 'Cancelled', TypeError: 'Could not connect', SyntaxError: 'Unreadable reply' };

/** Fetch and validate JSON. Identical requests in flight share one connection. `validate` must throw on a bad shape. */
export async function getJSON(url, { from, validate = (x) => x, timeout = 12000, retries = 1, force = false } = {}) {
  const record = provider(from);
  if (active.has(url)) return active.get(url);
  if (!force && Date.now() < record.retryAt) throw new Paused(`${from} is paused after repeated failures`);
  const job = (async () => {
    for (let attempt = 0; ; attempt++) {
      const started = performance.now();
      record.lastTry = Date.now();
      try {
        const reply = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeout) });
        if (reply.status === 404) { Object.assign(record, { ok: record.ok + 1, lastOk: Date.now(), streak: 0 }); throw new Missing(url); }
        if (!reply.ok) throw Object.assign(new Error(`Replied ${reply.status}`), { status: reply.status });
        const data = validate(await reply.json());
        Object.assign(record, { ok: record.ok + 1, streak: 0, lastOk: Date.now(), latency: Math.round(performance.now() - started), error: '', retryAt: 0 });
        return data;
      } catch (error) {
        if (error instanceof Missing) throw error;
        const pointless = error.status >= 400 && error.status < 500 && error.status !== 429;
        if (attempt < retries && !pointless) { await wait(400 * 2 ** attempt * (0.5 + Math.random())); continue; }
        record.failed++; record.streak++;
        record.error = FAULT[error.name] || error.message || 'Failed';
        if (record.streak >= 3) record.retryAt = Date.now() + Math.min(300000, 5000 * 2 ** (record.streak - 3)) * (0.75 + Math.random() / 2);
        throw error;
      }
    }
  })();
  active.set(url, job);
  try { return await job; } finally { active.delete(url); }
}

/** Run `work` over a list with a fixed number of connections. */
export async function pool(list, size, work) {
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => { while (queue.length) await work(queue.shift()); }));
}
