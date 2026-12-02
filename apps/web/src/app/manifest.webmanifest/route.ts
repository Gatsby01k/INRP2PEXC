import any192 from '../../../../../brand/app/icon-192.png';
import any512 from '../../../../../brand/app/icon-512.png';
import maskable512 from '../../../../../brand/app/icon-maskable-512.png';
import deskAny192 from '../../../../../brand/app/desk/icon-192.png';
import deskAny512 from '../../../../../brand/app/desk/icon-512.png';
import deskMaskable512 from '../../../../../brand/app/desk/icon-maskable-512.png';
import { appManifest, deskManifest } from '../../server/app-install.ts';
import { envFlag } from '../../server/env.ts';
import { hostConfig } from '../../server/hosts.ts';
import { surfaceForHost } from '../../server/surface.ts';

export const dynamic = 'force-dynamic';

/**
 * ADR 0035: the web app manifest, on the client host (the proxy answers it there without a session and refuses it on
 * the public site). The icons are the build's own hashed files, so a new icon is a new address and a phone fetches it
 * again. `ANDROID_PLAY_LISTED=true` once the app is live in Google Play: Chrome then offers the app instead of the site.
 *
 * ADR 0044: on the desk's host, the desk's own manifest — "Desk", with its own icons.
 */
export function GET(request: Request): Response {
  const desk = surfaceForHost(request.headers.get('host'), hostConfig()) === 'OPERATOR';
  const body = desk
    ? deskManifest({ icons: { any192: deskAny192.src, any512: deskAny512.src, maskable512: deskMaskable512.src } })
    : appManifest({
        icons: { any192: any192.src, any512: any512.src, maskable512: maskable512.src },
        playListed: envFlag('ANDROID_PLAY_LISTED'),
      });
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
