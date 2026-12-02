import type { Metadata } from 'next';
import iphone1125x2436 from '../../../../brand/app/splash/iphone-1125x2436.png';
import iphone1170x2532 from '../../../../brand/app/splash/iphone-1170x2532.png';
import iphone1179x2556 from '../../../../brand/app/splash/iphone-1179x2556.png';
import iphone1206x2622 from '../../../../brand/app/splash/iphone-1206x2622.png';
import iphone1242x2208 from '../../../../brand/app/splash/iphone-1242x2208.png';
import iphone1242x2688 from '../../../../brand/app/splash/iphone-1242x2688.png';
import iphone1260x2736 from '../../../../brand/app/splash/iphone-1260x2736.png';
import iphone1284x2778 from '../../../../brand/app/splash/iphone-1284x2778.png';
import iphone1290x2796 from '../../../../brand/app/splash/iphone-1290x2796.png';
import iphone1320x2868 from '../../../../brand/app/splash/iphone-1320x2868.png';
import iphone640x1136 from '../../../../brand/app/splash/iphone-640x1136.png';
import iphone750x1334 from '../../../../brand/app/splash/iphone-750x1334.png';
import iphone828x1792 from '../../../../brand/app/splash/iphone-828x1792.png';
import deskAppleIcon from '../../../../brand/app/desk/apple-icon-180.png';
import { IPHONE_SCREENS, appMetadata, deskMetadata, splashFile, splashMedia } from './app-install.ts';

export { APP_VIEWPORT, DESK_VIEWPORT } from './app-install.ts';

/**
 * The iPhone app's launch pictures (`scripts/app-splash.ts`), one per screen in `IPHONE_SCREENS`, as files of the build:
 * each has its own hashed address, so a phone that saved the app keeps the one it took and a new picture is a new file.
 */
const PICTURES: Record<string, { src: string }> = {
  'iphone-1125x2436.png': iphone1125x2436,
  'iphone-1170x2532.png': iphone1170x2532,
  'iphone-1179x2556.png': iphone1179x2556,
  'iphone-1206x2622.png': iphone1206x2622,
  'iphone-1242x2208.png': iphone1242x2208,
  'iphone-1242x2688.png': iphone1242x2688,
  'iphone-1260x2736.png': iphone1260x2736,
  'iphone-1284x2778.png': iphone1284x2778,
  'iphone-1290x2796.png': iphone1290x2796,
  'iphone-1320x2868.png': iphone1320x2868,
  'iphone-640x1136.png': iphone640x1136,
  'iphone-750x1334.png': iphone750x1334,
  'iphone-828x1792.png': iphone828x1792,
};

const STARTUP_IMAGES = IPHONE_SCREENS.map((screen) => {
  const picture = PICTURES[splashFile(screen)];
  if (!picture) throw new Error(`No launch picture for ${splashFile(screen)}: run pnpm --filter @inrp2p/web app:splash`);
  return { url: picture.src, media: splashMedia(screen) };
});

/** What every page of the client host says about the app (`appMetadata`), with an iPhone's launch pictures. */
export const APP_METADATA: Metadata = appMetadata(STARTUP_IMAGES);

/** What the desk's pages say about the desk app (ADR 0044), with its own home-screen icon. */
export const DESK_METADATA: Metadata = deskMetadata(STARTUP_IMAGES, deskAppleIcon.src);
