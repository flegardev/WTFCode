import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const script = readFileSync(new URL('../public/assets/js/scan-progress.js', import.meta.url), 'utf8');
const running = { job: { state: 'running', terminal: false }, evidence_ready: false };

async function page(...responses) {
    class Element {}
    const error = new Element();
    const label = {};
    const root = Object.assign(new Element(), {
        dataset: { scanEndpoint: '/scan-status.php', evidenceLoaded: 'false' },
        closest: () => ({ querySelector: () => label }),
        querySelector: key => key === '[data-scan-error]' ? error : null,
    });
    const events = {};
    const timers = new Map();
    let reloads = 0;
    const window = {
        setTimeout: (callback, delay) => timers.set(callback, delay) && callback,
        clearTimeout: key => timers.delete(key),
        location: { reload: () => reloads++ },
        addEventListener: (key, fn) => { events[key] = fn; },
    };
    runInNewContext(script, {
        document: { querySelector: () => root, addEventListener() {} },
        window, HTMLElement: Element, HTMLProgressElement: Element, AbortController,
        fetch: async (_, { signal }) => {
            const next = responses.shift();
            if (next === 'hang') return new Promise((_, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason));
            });
            return typeof next === 'number' ? new Response('', { status: next }) : Response.json(next);
        },
    });
    await setImmediate();
    return {
        events, timers, error, label, reloads: () => reloads,
        async tick(delay) {
            assert.deepEqual([...timers.values()], [delay]);
            const [callback] = timers.keys();
            timers.delete(callback);
            callback();
            await setImmediate();
        },
    };
}

test('timeout, malformed response and server outage back off then recover', async () => {
    const p = await page('hang', {}, 503, running, { job: { state: 'completed', terminal: true }, evidence_ready: true });
    await p.tick(12000);
    await p.tick(5000);
    assert.match(p.error.textContent, /Retrying/);
    await p.tick(10000);
    await p.tick(20000);
    assert.equal(p.error.hidden, true);
    assert.equal(p.label.textContent, 'running');
    await p.tick(2500);
    assert.equal(p.label.textContent, 'completed');
    assert.equal(p.reloads(), 1);
    assert.equal(p.timers.size, 0);
});

for (const status of [401, 403, 404]) {
    test(`HTTP ${status} stops polling with an actionable message`, async () => {
        const p = await page(status);
        assert.match(p.error.textContent, status === 401 ? /Sign in/ : /no longer available/);
        assert.equal(p.timers.size, 0);
    });
}

test('navigation cancels requests and restoring a cached page resumes polling', async () => {
    const p = await page('hang', running, { job: null, evidence_ready: false });
    p.events.pagehide();
    p.events.pageshow({ persisted: true });
    await setImmediate();
    await p.tick(2500);
    assert.equal(p.timers.size, 0);
});
