import badge from '../../../../../brand/app/badge-96.png';
import icon from '../../../../../brand/app/icon-192.png';
import { serviceWorkerSource } from '../../server/service-worker.ts';

/**
 * The client host's service worker (`server/service-worker.ts`): push notifications with the app's icon, and the app's
 * own page instead of the browser's error when the phone has no connection. Served from the host's root, so its scope
 * is the whole app; never kept by a cache, so a new version reaches every phone with the deploy.
 */
const SOURCE = serviceWorkerSource({ icon: icon.src, badge: badge.src });

export function GET(): Response {
  return new Response(SOURCE, {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache', 'service-worker-allowed': '/' },
  });
}
