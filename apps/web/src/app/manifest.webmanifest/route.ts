import any192 from '../../../../../brand/app/icon-192.png';
import any512 from '../../../../../brand/app/icon-512.png';
import maskable512 from '../../../../../brand/app/icon-maskable-512.png';
import { appManifest } from '../../server/app-install.ts';
import { envFlag } from '../../server/env.ts';

export const dynamic = 'force-dynamic';

/**
 * ADR 0035: the web app manifest, on the client host (the proxy answers it there without a session and refuses it
 * elsewhere). The icons are the build's own hashed files, so a new icon is a new address and a phone fetches it again.
 * `ANDROID_PLAY_LISTED=true` once the app is live in Google Play: Chrome then offers the app instead of the site.
 */
export function GET(): Response {
  const body = appManifest({
    icons: { any192: any192.src, any512: any512.src, maskable512: maskable512.src },
    playListed: envFlag('ANDROID_PLAY_LISTED'),
  });
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
