import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { OFFLINE_SCRIPT, offlineContentSecurityPolicy, offlinePage, offlineScriptHash, serviceWorkerSource } from '../src/server/service-worker.ts';

const ORIGIN = 'https://app.inrp2p.com';
const ASSETS = { icon: '/_next/static/media/icon-192.abc.png', badge: '/_next/static/media/badge-96.def.png' };

type Listener = (event: unknown) => void;

/** The worker's script, run in a sandbox with the parts of a service worker's world it touches. */
function worker(options: { online: boolean; preload?: boolean }) {
  const listeners = new Map<string, Listener>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const fetched: string[] = [];
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: () => Promise.resolve(),
    registration: {
      navigationPreload: { enable: () => Promise.resolve() },
      showNotification: (title: string, opts: Record<string, unknown>) => {
        shown.push({ title, options: opts });
        return Promise.resolve();
      },
    },
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([]), openWindow: () => Promise.resolve(null) },
  };
  const fetch = (request: Request) => {
    fetched.push(request.url);
    return options.online ? Promise.resolve(new Response('from the network', { status: 200 })) : Promise.reject(new TypeError('Failed to fetch'));
  };
  vm.runInNewContext(serviceWorkerSource(ASSETS), { self, fetch, Response, URL, Date });

  const navigate = async (path: string, init: { method?: string; mode?: string } = {}) => {
    let answer: Promise<Response> | undefined;
    const request = { url: `${ORIGIN}${path}`, method: init.method ?? 'GET', mode: init.mode ?? 'navigate' } as unknown as Request;
    const preloadResponse = options.preload === false
      ? Promise.resolve(undefined)
      : options.online
        ? Promise.resolve(new Response('preloaded', { status: 200 }))
        : Promise.reject(new TypeError('Failed to fetch'));
    preloadResponse.catch(() => undefined);
    listeners.get('fetch')!({ request, preloadResponse, respondWith: (r: Promise<Response>) => (answer = r) });
    return answer === undefined ? undefined : await answer;
  };

  const push = async (data: unknown) => {
    let done: Promise<unknown> | undefined;
    listeners.get('push')!({ data: { json: () => data }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    return shown.at(-1)!;
  };

  const install = async (addRoutes?: (routes: unknown) => Promise<void>) => {
    const waits: Promise<unknown>[] = [];
    listeners.get('install')!({ addRoutes, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };

  return { navigate, push, install, fetched };
}

describe('the client host’s service worker (ADR 0035 §2.7)', () => {
  it('is a script a browser can run', () => {
    expect(() => new vm.Script(serviceWorkerSource(ASSETS))).not.toThrow();
  });

  it('answers a page load with the server’s page, preloaded, and never a kept one', async () => {
    const sw = worker({ online: true });
    const page = await sw.navigate('/exchange');
    expect(await page!.text()).toBe('preloaded');
    expect(sw.fetched).toEqual([]);
  });

  it('asks the network itself where the browser has no preload', async () => {
    const sw = worker({ online: true, preload: false });
    expect(await (await sw.navigate('/history'))!.text()).toBe('from the network');
    expect(sw.fetched).toEqual([`${ORIGIN}/history`]);
  });

  it('answers a page load with no connection with the app’s own page, a 200 a Trusted Web Activity accepts', async () => {
    const sw = worker({ online: false });
    const page = (await sw.navigate('/trades/T-1'))!;
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toBe(offlineContentSecurityPolicy());
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(await page.text()).toContain('No internet right now');
  });

  it('steps aside for everything that is not a page load', async () => {
    const sw = worker({ online: false });
    expect(await sw.navigate('/exchange?_rsc=1', { mode: 'cors' })).toBeUndefined();
    expect(await sw.navigate('/_next/static/chunks/a.js', { mode: 'no-cors' })).toBeUndefined();
    expect(await sw.navigate('/exchange', { method: 'POST' })).toBeUndefined();
  });

  it('routes everything but page loads past itself where the browser can, and installs where it cannot', async () => {
    let routes: unknown;
    await worker({ online: true }).install((r) => {
      routes = r;
      return Promise.resolve();
    });
    expect(routes).toEqual(['same-origin', 'no-cors', 'cors'].map((mode) => ({ condition: { requestMode: mode }, source: 'network' })));
    await expect(worker({ online: true }).install(() => Promise.reject(new TypeError('unknown condition')))).resolves.toBeUndefined();
    await expect(worker({ online: true }).install()).resolves.toBeUndefined();
  });

  it('shows a pushed note with the app’s icon, and opens only a page of the app', async () => {
    const sw = worker({ online: true });
    const note = await sw.push({ title: 'The trader has paid', body: 'Check your bank.', url: '/trades/T-1', tag: 'T-1' });
    expect(note.title).toBe('The trader has paid');
    expect(note.options).toMatchObject({ body: 'Check your bank.', icon: ASSETS.icon, badge: ASSETS.badge, tag: 'T-1', renotify: true, data: { url: '/trades/T-1' } });
    expect((await sw.push({ title: 'x', url: '//evil.example/steal' })).options['data']).toEqual({ url: '/exchange' });
    expect((await sw.push({ title: 'x', url: 'https://evil.example/' })).options['data']).toEqual({ url: '/exchange' });
    expect((await sw.push({ title: 'x' })).options['renotify']).toBe(false);
  });

  it('rings for a call: it stays until answered, vibrates like a ring, and a note does neither (ADR 0047)', async () => {
    const sw = worker({ online: true });
    const call = await sw.push({ title: 'A seller took your price', body: 'Start the deal by 14:20 IST.', url: '/exchange', tag: 'bhai-call:inbox:0d3f6c1e', call: true });
    // The Android app knows a call by this tag and shows it as an incoming call; a browser keeps it on screen.
    expect(call.options).toMatchObject({ tag: 'bhai-call:inbox:0d3f6c1e', requireInteraction: true, actions: [{ action: 'answer', title: 'Answer' }], data: { url: '/exchange' } });
    expect((call.options['vibrate'] as number[]).reduce((a, b) => a + b, 0)).toBeGreaterThan(3000);
    const note = await sw.push({ title: 'Your deal started', body: 'x', url: '/exchange', tag: 'inbox:1' });
    expect(note.options['requireInteraction']).toBeUndefined();
    expect(note.options['actions']).toBeUndefined();
    expect(note.options['vibrate']).toEqual([80, 60, 80]);
  });
});

describe('the offline page', () => {
  it('runs its one script by hash, and fetches nothing but the liveness probe', () => {
    const page = offlinePage();
    expect(page).toContain(`<script>${OFFLINE_SCRIPT}</script>`);
    expect(offlineScriptHash()).toBe(`sha256-${createHash('sha256').update(OFFLINE_SCRIPT).digest('base64')}`);
    expect(offlineContentSecurityPolicy()).toContain(`script-src '${offlineScriptHash()}'`);
    expect(offlineContentSecurityPolicy()).toMatch(/default-src 'none'/);
    // No file of any kind: the mark is drawn in the page.
    expect(page).not.toMatch(/\s(src|href)=/);
    expect(page).toContain('<svg');
    expect(OFFLINE_SCRIPT).toContain('/api/health/live');
  });
});
