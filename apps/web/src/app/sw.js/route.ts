import badge from '../../../../../brand/app/badge-96.png';
import icon from '../../../../../brand/app/icon-192.png';
import devanagari from '../../../../../packages/ui/fonts/AnekDevanagari-Variable.woff2';
import latin from '../../../../../packages/ui/fonts/AnekLatin-Variable.woff2';
import { serviceWorkerSource } from '../../server/service-worker.ts';

/**
 * A font's address on the pages. A route is handed the server's own copy of the file (`/server/assets/…`), a page the
 * one it serves; both have the same name, made of what is in the file. `e2e/client.spec.ts` holds the two together.
 */
const onPages = (copy: string): string => `/_next/static/media/${copy.slice(copy.lastIndexOf('/') + 1)}`;

/**
 * The client host's service worker (`server/service-worker.ts`): push notifications with the app's icon, and the app's
 * own page instead of the browser's error when the phone has no connection. Served from the host's root, so its scope
 * is the whole app; never kept by a cache, so a new version reaches every phone with the deploy.
 */
const SOURCE = serviceWorkerSource({ icon: icon.src, badge: badge.src, fonts: { latin: onPages(latin), devanagari: onPages(devanagari) } });

export function GET(): Response {
  return new Response(SOURCE, {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache', 'service-worker-allowed': '/' },
  });
}
