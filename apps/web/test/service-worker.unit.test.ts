import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { OFFLINE_WORDS } from '../src/content/window/offline.ts';
import { OFFLINE_SCRIPT, offlineContentSecurityPolicy, offlinePage, offlineScriptHash } from '../src/server/offline-page.ts';
import { serviceWorkerSource } from '../src/server/service-worker.ts';

const ORIGIN = 'https://app.inrp2p.com';
const FONTS = { latin: '/_next/static/media/latin.123.woff2', devanagari: '/_next/static/media/devanagari.456.woff2' };
const ASSETS = { icon: '/_next/static/media/icon-192.abc.png', badge: '/_next/static/media/badge-96.def.png', fonts: FONTS };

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

/** The page's script, run as a phone runs it: with the cookies it kept and, or not, a connection. */
function offline(cookie: string, options: { online: boolean } = { online: false }) {
  const at = new Map<string, { textContent: string; onclick?: () => void }>();
  for (const id of ['heading', 'body', 'key', 'waiting']) at.set(id, { textContent: '' });
  const listeners = new Map<string, () => void>();
  const waits: { run: () => void; ms: number }[] = [];
  const documentElement = { lang: 'en' };
  let reloads = 0;
  const asked: string[] = [];
  vm.runInNewContext(OFFLINE_SCRIPT, {
    document: {
      cookie,
      documentElement,
      getElementById: (id: string) => {
        const found = at.get(id)!;
        return Object.assign(found, { addEventListener: (_: string, fn: () => void) => (found.onclick = fn) });
      },
    },
    location: { reload: () => (reloads += 1) },
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
    setTimeout: (run: () => void, ms: number) => waits.push({ run, ms }),
    fetch: (path: string) => {
      asked.push(path);
      return options.online ? Promise.resolve({ ok: true }) : Promise.reject(new TypeError('Failed to fetch'));
    },
    Math,
  });
  const said = () => Object.fromEntries([...at].map(([id, node]) => [id, node.textContent]));
  return { said, lang: () => documentElement.lang, press: () => at.get('key')!.onclick!(), back: () => listeners.get('online')!(), waits, asked, reloads: () => reloads };
}

describe('the offline page', () => {
  it('runs its one script by hash, and may ask for the site’s letters and the liveness probe, nothing else', () => {
    const page = offlinePage(FONTS);
    expect(page).toContain(`<script>${OFFLINE_SCRIPT}</script>`);
    expect(offlineScriptHash()).toBe(`sha256-${createHash('sha256').update(OFFLINE_SCRIPT).digest('base64')}`);
    const policy = offlineContentSecurityPolicy();
    expect(policy).toContain(`script-src '${offlineScriptHash()}'`);
    expect(policy).toMatch(/default-src 'none'/);
    expect(policy).not.toMatch(/https?:|data:|\*/);
    // No picture and no file but the letters, which the phone may still have: the window is drawn in the page.
    expect(page).not.toMatch(/\s(src|href)=(?!"#)/);
    expect(page.match(/url\((?!#)[^)]*\)/g)).toEqual([`url(${FONTS.latin})`, `url(${FONTS.devanagari})`]);
    expect(page).toContain('<svg class="window"');
    expect(OFFLINE_SCRIPT).toContain('/api/health/live');
  });

  it('stays a small part of the worker the phone keeps', () => {
    expect(gzipSync(serviceWorkerSource(ASSETS)).byteLength).toBeLessThan(8 * 1024);
  });

  it('is in English as it stands, and speaks the language the person chose', () => {
    const page = offlinePage(FONTS);
    expect(page).toContain('<html lang="en">');
    for (const word of Object.values(OFFLINE_WORDS.en)) expect(page).toContain(`>${word}<`);

    expect(offline('').said()).toEqual({ heading: '', body: '', key: '', waiting: '' });
    expect(offline('inrp2p_lang=en').lang()).toBe('en');
    expect(offline('inrp2p_lang=fr; other=hi').lang()).toBe('en');
    const hindi = offline('a=1; inrp2p_lang=hi; b=2');
    expect(hindi.said()).toEqual(OFFLINE_WORDS.hi);
    expect(hindi.lang()).toBe('hi');
    const hinglish = offline('inrp2p_lang=hg');
    expect(hinglish.said()).toEqual(OFFLINE_WORDS.hg);
    expect(hinglish.lang()).toBe('hi-Latn');
  });

  it('comes back when asked, when the phone says so and when the probe answers, asked less often each time', async () => {
    const away = offline('');
    expect(away.reloads()).toBe(0);
    for (const ms of [3000, 6000, 12000, 24000, 30000, 30000]) {
      const wait = away.waits.shift()!;
      expect(wait.ms).toBe(ms);
      wait.run();
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(away.asked).toEqual(Array.from({ length: 6 }, () => '/api/health/live'));
    expect(away.reloads()).toBe(0);
    away.press();
    away.back();
    expect(away.reloads()).toBe(2);

    const back = offline('', { online: true });
    back.waits.shift()!.run();
    await Promise.resolve();
    expect(back.reloads()).toBe(1);
  });
});
