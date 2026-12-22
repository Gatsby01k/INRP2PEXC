/**
 * The client host's service worker (ADR 0033 §2.6, ADR 0035 §2.7), as the script `/sw.js` serves.
 *
 * It does three things and holds nothing of the person's:
 *
 * - **Push.** A pushed note — a title, a sentence, a path of the product — is shown as a notification with the app's
 *   icon (and, in Android's status bar, the mark alone: white on nothing, the only small icon Android draws as it is).
 *   A tap opens its page in the app already open, or opens the app. A call (ADR 0047: someone waits for this person's
 *   answer on a clock) stays on screen until it is answered and says "Answer"; the Android app shows the same
 *   notification as an incoming call, which it knows by the tag (`bhai-call:…`).
 * - **No dead screen when the phone is offline.** A page asked for while there is no connection is answered with a page
 *   of the app's own (`offline-page.ts`) instead of the browser's error. Nothing is ever kept: a page is always the
 *   server's, fresh, and the offline page is written into the worker itself, drawing and all, so it needs no cache.
 * - **No slower for it.** A worker that answers page loads would add its own start to every one of them; navigation
 *   preload asks the server for the page at the same moment the worker starts, so the page is as fast as without one.
 *   Everything else — the app's scripts, its data requests, server actions, pictures — is routed past the worker by the
 *   browser itself where it can (Chrome's static routes), so the worker does not even start for them; elsewhere it is
 *   asked and steps aside.
 */

import { createHash } from 'node:crypto';
import { type OfflineFonts, offlineContentSecurityPolicy, offlinePage } from './offline-page.ts';

export interface ServiceWorkerAssets {
  /** The app's icon (192 px), shown on notifications. */
  readonly icon: string;
  /** The mark alone, white on transparency, for Android's status bar. */
  readonly badge: string;
  /** The site's letters, for the page of a phone with no connection. */
  readonly fonts: OfflineFonts;
}

/**
 * The worker's script. A new deploy that changes it is a new worker, which takes over at once: it keeps nothing, so an
 * old page and a new worker never disagree about a file.
 */
export function serviceWorkerSource(assets: ServiceWorkerAssets): string {
  const body = `
const ICON = ${JSON.stringify(assets.icon)};
const BADGE = ${JSON.stringify(assets.badge)};
const OFFLINE_PAGE = ${JSON.stringify(offlinePage(assets.fonts))};
const OFFLINE_CSP = ${JSON.stringify(offlineContentSecurityPolicy())};

self.addEventListener('install', (event) => {
  // Only page loads are the worker's: the browser sends everything else straight to the network without starting it,
  // where it knows how (Chrome 123 and later). A browser that does not still asks the worker, which steps aside.
  if (typeof event.addRoutes === 'function') {
    try {
      event.waitUntil(event.addRoutes(['same-origin', 'no-cors', 'cors'].map((mode) => ({ condition: { requestMode: mode }, source: 'network' }))).catch(() => undefined));
    } catch (e) { /* routes are a speed-up, never a condition */ }
  }
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

// 200, not 503: Chrome holds an app in a Trusted Web Activity to a page that answers offline, and counts an error
// status against it.
const offline = () => new Response(OFFLINE_PAGE, {
  status: 200,
  headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': OFFLINE_CSP,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  },
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Always the server's page, never a kept one: the worker only stands in when there is no connection at all.
    event.respondWith((async () => {
      try {
        const preloaded = await event.preloadResponse;
        if (preloaded) return preloaded;
        return await fetch(request);
      } catch (error) {
        return offline();
      }
    })());
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  const title = typeof data.title === 'string' ? data.title : 'INRP2P';
  const url = typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/exchange';
  const tag = typeof data.tag === 'string' ? data.tag : undefined;
  const call = data.call === true;
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof data.body === 'string' ? data.body : '',
    tag,
    // A note that replaces an earlier one about the same deal still alerts: it is news.
    renotify: tag !== undefined,
    icon: ICON,
    badge: BADGE,
    timestamp: Date.now(),
    // A call rings like one and waits for its answer; a note taps the wrist and goes.
    vibrate: call ? [600, 300, 600, 300, 600, 300, 600] : [80, 60, 80],
    ...(call ? { requireInteraction: true, actions: [{ action: 'answer', title: 'Answer' }] } : {}),
    data: { url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/exchange';
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => w.focused) || windows.find((w) => w.visibilityState === 'visible') || windows[0];
    if (open && 'focus' in open) {
      await open.focus();
      if ('navigate' in open) {
        try { await open.navigate(url.href); return; } catch (e) { /* not this worker's page: open a new one */ }
      } else {
        return;
      }
    }
    await self.clients.openWindow(url.href);
  })());
});
`;
  const version = createHash('sha256').update(body, 'utf8').digest('hex').slice(0, 12);
  return `/* INRP2P service worker ${version} */${body}`;
}
