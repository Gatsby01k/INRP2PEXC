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
 *   of the app's own — the mark, what is happening, and a way back that takes itself the moment the connection does —
 *   instead of the browser's error. Nothing is ever kept: a page is always the server's, fresh, and the offline page is
 *   written into the worker itself, mark and all, so it needs no file and no cache.
 * - **No slower for it.** A worker that answers page loads would add its own start to every one of them; navigation
 *   preload asks the server for the page at the same moment the worker starts, so the page is as fast as without one.
 *   Everything else — the app's scripts, its data requests, server actions, pictures — is routed past the worker by the
 *   browser itself where it can (Chrome's static routes), so the worker does not even start for them; elsewhere it is
 *   asked and steps aside.
 */

import { createHash } from 'node:crypto';

export interface ServiceWorkerAssets {
  /** The app's icon (192 px), shown on notifications. */
  readonly icon: string;
  /** The mark alone, white on transparency, for Android's status bar. */
  readonly badge: string;
}

/** Where the offline page asks whether the connection is back: liveness, which reads nothing. */
export const ONLINE_PROBE_PATH = '/api/health/live';

/**
 * The offline page's only script: back to the page asked for as soon as the connection is — when the phone says so, or
 * when the probe answers, asked a little less often each time — and at once on "Try again".
 */
export const OFFLINE_SCRIPT = [
  '(function(){',
  'var again=function(){location.reload();};',
  "document.getElementById('again').addEventListener('click',again);",
  "addEventListener('online',again);",
  'var wait=3000;',
  'var probe=function(){',
  `fetch(${JSON.stringify(ONLINE_PROBE_PATH)},{cache:'no-store'}).then(function(r){if(r.ok){again();}else{later();}},later);`,
  '};',
  'var later=function(){setTimeout(probe,wait);wait=Math.min(wait*2,30000);};',
  'later();',
  '})();',
].join('');

/** The hash a Content-Security-Policy names the offline script by. */
export function offlineScriptHash(): string {
  return `sha256-${createHash('sha256').update(OFFLINE_SCRIPT, 'utf8').digest('base64')}`;
}

/**
 * The offline page's own policy. It is made by the worker, not the server, so it carries its own: its one script by
 * hash, its own styles, and the probe — nothing else, anywhere. The mark is drawn in the page, not fetched.
 */
export function offlineContentSecurityPolicy(): string {
  return [
    "default-src 'none'",
    `script-src '${offlineScriptHash()}'`,
    "style-src 'unsafe-inline'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** The mark's geometry, as `components/MarkArt.tsx` draws it on its 512 grid: three arcs, three spokes, the rupee hub. */
const MARK_CX = 256;
const MARK_CY = 250;
const MARK_R = 150;
const markPoint = (deg: number): string => {
  const a = (deg * Math.PI) / 180;
  return `${(MARK_CX + MARK_R * Math.cos(a)).toFixed(1)} ${(MARK_CY + MARK_R * Math.sin(a)).toFixed(1)}`;
};
const markArc = (from: number, to: number): string => `M${markPoint(from)}A${MARK_R} ${MARK_R} 0 0 1 ${markPoint(to)}`;

/**
 * The app's icon drawn in the page — the mark in white on the orange tile — so the offline page needs no file to show
 * it, and nothing has to be kept for it.
 */
export function appIconSvg(size: number): string {
  const arcs = [markArc(170, 242), markArc(298, 370), markArc(56, 124)].join('');
  const nodes: [number, number][] = [[256, 128], [150, 312], [362, 312]];
  const spokes = nodes.map(([x, y]) => `M${MARK_CX} ${MARK_CY}L${x} ${y}`).join('');
  const dots = nodes.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="24"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}" aria-hidden="true" focusable="false">`
    + '<rect width="512" height="512" rx="150" fill="#f04e23"/>'
    // The mark fills the tile as it does on the app's icon: scaled about its centre (256, 250) to the tile's (256, 256).
    + '<g transform="translate(-46.1 -39) scale(1.18)">'
    + `<path d="${arcs}" fill="none" stroke="#fff" stroke-width="32"/>`
    + `<path d="${spokes}" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round"/>`
    + `<g fill="#fff">${dots}<circle cx="${MARK_CX}" cy="${MARK_CY}" r="50"/></g>`
    + `<path d="M8.5 7.5h7 M8.5 10.5h7 M10 7.5c2.6 0 3.9 1.1 3.9 2.9 0 1.9-1.4 3-3.9 3H9l4.8 3.6" transform="translate(${MARK_CX} ${MARK_CY}) scale(4.6) translate(-12.2 -12.3)" fill="none" stroke="#f04e23" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
    + '</g></svg>';
}

/**
 * The page a phone with no connection sees instead of the browser's error: the app's room and mark, plain words, and a
 * way back. It says what is true while the person is away — the USDT of a deal stays locked — and promises nothing
 * else: a deal's clock does not stop for a phone that is offline.
 */
export function offlinePage(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#faf8f5">
<title>Offline — INRP2P Exchange</title>
<style>
:root{color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{display:grid;min-height:100vh;min-height:100dvh;place-items:center;padding:max(28px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) max(28px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left));font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#121317;background:radial-gradient(360px 300px at 100% 0,rgba(255,116,58,.38),transparent 70%),radial-gradient(320px 240px at 10% -8%,rgba(255,206,160,.55),transparent 72%),#faf8f5}
main{width:100%;max-width:400px;text-align:center}
svg{display:block;margin:0 auto;border-radius:22px;box-shadow:0 18px 40px -18px rgba(240,78,35,.75)}
.eyebrow{margin:28px 0 10px;font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:#b83a14}
h1{margin:0;font-size:30px;font-weight:700;line-height:1.12;letter-spacing:-.02em}
.lede{margin:14px 0 0;color:rgba(18,19,23,.7)}
button{margin-top:30px;min-height:52px;padding:0 30px;border:0;border-radius:999px;background:#121317;color:#fff;font:inherit;font-weight:600;cursor:pointer}
button:focus-visible{outline:3px solid #f04e23;outline-offset:3px}
.status{margin:16px 0 0;font-size:13px;color:rgba(18,19,23,.55)}
.dot{display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:#f04e23;vertical-align:1px}
</style></head>
<body><main>
${appIconSvg(76)}
<p class="eyebrow">INRP2P Exchange</p>
<h1>No internet right now</h1>
<p class="lede">Nothing is lost: a deal’s USDT stays locked with Bhai while you are away. This page comes back by itself the moment the connection does.</p>
<button type="button" id="again">Try again</button>
<p class="status" role="status"><span class="dot" aria-hidden="true"></span>Waiting for the connection</p>
</main><script>${OFFLINE_SCRIPT}</script></body></html>`;
}

/**
 * The worker's script. A new deploy that changes it is a new worker, which takes over at once: it keeps nothing, so an
 * old page and a new worker never disagree about a file.
 */
export function serviceWorkerSource(assets: ServiceWorkerAssets): string {
  const body = `
const ICON = ${JSON.stringify(assets.icon)};
const BADGE = ${JSON.stringify(assets.badge)};
const OFFLINE_PAGE = ${JSON.stringify(offlinePage())};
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
