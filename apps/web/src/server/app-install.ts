/**
 * ADR 0035: the client workspace as an app on a phone.
 *
 * The site itself is the app. The web app manifest makes the client host installable (Chrome on Android offers it on its
 * own); the Android app in Google Play is the same site in a Trusted Web Activity — Chrome, full-screen, with no browser
 * bar — which Android allows only once this host states, in `assetlinks.json`, that the app signed with these
 * certificates is its own. One build serves the site and the app, so a release reaches both at once and the app is never
 * updated through the store for a change to a page.
 */

import type { Metadata, Viewport } from 'next';
import { ANDROID_PACKAGE } from '../components/app-runtime.ts';
import { MANIFEST_PATH } from './surface.ts';

export { ANDROID_APP_VERSION, ANDROID_PACKAGE } from '../components/app-runtime.ts';

/** The apps' colours: the operator desk's room behind its bar, and the window's orange for the client's app, launch screen and all. */
export const APP_ROOM = '#faf8f5';
export const APP_ORANGE = '#f04e23';

/** An iPhone screen in portrait: points across and down, and pixels per point. */
export interface IphoneScreen {
  readonly width: number;
  readonly height: number;
  readonly ratio: 2 | 3;
}

/**
 * Every iPhone screen size with a home screen app (ADR 0035 §2.8): iOS shows the launch picture made for the exact
 * screen, and white for one it has none for. Newest first; one size serves several models.
 */
export const IPHONE_SCREENS: readonly IphoneScreen[] = [
  { width: 440, height: 956, ratio: 3 }, // 16 Pro Max, 17 Pro Max
  { width: 430, height: 932, ratio: 3 }, // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  { width: 428, height: 926, ratio: 3 }, // 12 Pro Max, 13 Pro Max, 14 Plus
  { width: 420, height: 912, ratio: 3 }, // Air
  { width: 414, height: 896, ratio: 3 }, // XS Max, 11 Pro Max
  { width: 414, height: 896, ratio: 2 }, // XR, 11
  { width: 414, height: 736, ratio: 3 }, // 6 Plus, 7 Plus, 8 Plus
  { width: 402, height: 874, ratio: 3 }, // 16 Pro, 17, 17 Pro
  { width: 393, height: 852, ratio: 3 }, // 14 Pro, 15, 15 Pro, 16
  { width: 390, height: 844, ratio: 3 }, // 12, 12 Pro, 13, 13 Pro, 14, 16e
  { width: 375, height: 812, ratio: 3 }, // X, XS, 11 Pro, 12 mini, 13 mini
  { width: 375, height: 667, ratio: 2 }, // 6, 7, 8, SE (2nd and 3rd)
  { width: 320, height: 568, ratio: 2 }, // SE (1st), 5s
];

/** The launch picture's file in `brand/app/splash/`, by its size in pixels. */
export function splashFile(screen: IphoneScreen): string {
  return `iphone-${screen.width * screen.ratio}x${screen.height * screen.ratio}.png`;
}

/** The media query iOS matches a launch picture to the phone by. */
export function splashMedia(screen: IphoneScreen): string {
  return `screen and (device-width: ${screen.width}px) and (device-height: ${screen.height}px) and (-webkit-device-pixel-ratio: ${screen.ratio}) and (orientation: portrait)`;
}

/**
 * What every page of the client host says about the app: its manifest, its name on an iPhone's home screen, the
 * colour of the bar above it, and the picture an iPhone shows while the app opens (`app-frame.ts` adds the pictures,
 * which are files of the build). The workspace, the sign-in and the trader's way in carry it — the pages a person can
 * be on when the phone offers to install.
 */
export function appMetadata(startupImages: readonly { url: string; media: string }[]): Metadata {
  return {
    manifest: MANIFEST_PATH,
    appleWebApp: { capable: true, title: 'INRP2P', statusBarStyle: 'default', startupImage: [...startupImages] },
  };
}

/**
 * The page reaches every edge of the screen — under an iPhone's rounded corners, beside its notch turned sideways,
 * behind the home indicator — and lays its own work inside the safe area (`env(safe-area-inset-*)`), which iOS only
 * reports to a page that asks for the whole screen.
 */
export const APP_VIEWPORT: Viewport = { themeColor: APP_ORANGE, viewportFit: 'cover' };

export interface AppIcons {
  readonly any192: string;
  readonly any512: string;
  readonly maskable512: string;
}

export interface AppManifestOptions {
  readonly icons: AppIcons;
  /** The app is live in Google Play: Chrome then offers it there instead of installing the site. */
  readonly playListed: boolean;
}

/**
 * The manifest. `start_url` is the host's root, which the proxy sends to the person's own first page — the Exchange,
 * or a trader's desk — so the one icon opens whoever's workspace it is. `id` is fixed: Chrome knows an installed app by
 * it, and a new one would be a second app on the phone.
 */
export function appManifest({ icons, playListed }: AppManifestOptions): Record<string, unknown> {
  return {
    id: '/',
    name: 'INRP2P Exchange',
    short_name: 'INRP2P',
    description: 'Buy and sell USDT for rupees, person to person. Bhai holds the USDT until the rupees land.',
    lang: 'en',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone'],
    background_color: APP_ORANGE,
    theme_color: APP_ORANGE,
    categories: ['finance'],
    icons: [
      { src: icons.any192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: icons.any512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: icons.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // A link to the app opened while it is already open — a deal link in Telegram, a notification — goes to the window
    // that is open, not a second one.
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
    shortcuts: [
      { name: 'Sell and buy', url: '/exchange', icons: [{ src: icons.any192, sizes: '192x192', type: 'image/png' }] },
      { name: 'Passbook', url: '/history', icons: [{ src: icons.any192, sizes: '192x192', type: 'image/png' }] },
      { name: 'Ask Bhai', url: '/robot', icons: [{ src: icons.any192, sizes: '192x192', type: 'image/png' }] },
    ],
    related_applications: [{ platform: 'play', id: ANDROID_PACKAGE, url: `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}` }],
    prefer_related_applications: playListed,
  };
}

/**
 * ADR 0044: the operator desk as an app of its own, on a phone and on a computer — "Desk" on the home screen or in the
 * dock, opening at Today, signed in with Face ID. Its icons are the client app's turned round (`scripts/desk-icons.ts`):
 * the mark in orange on ivory, so the two never look like one app. It names nothing about the business, and offers no
 * shortcut into it: it is answered without a session.
 */
export function deskManifest({ icons }: { icons: AppIcons }): Record<string, unknown> {
  return {
    id: '/',
    name: 'INRP2P Desk',
    short_name: 'Desk',
    description: 'The INRP2P operator desk.',
    lang: 'en',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone'],
    background_color: APP_ROOM,
    theme_color: APP_ROOM,
    icons: [
      { src: icons.any192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: icons.any512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: icons.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
  };
}

/**
 * What the desk's pages say about the desk app: its manifest, its name and icon on an iPhone's home screen, and the
 * launch picture (the client app's — the brand's orange with the mark — `app-frame.ts`).
 */
export function deskMetadata(startupImages: readonly { url: string; media: string }[], appleIcon: string): Metadata {
  return {
    manifest: MANIFEST_PATH,
    icons: { apple: [{ url: appleIcon, sizes: '180x180', type: 'image/png' }] },
    appleWebApp: { capable: true, title: 'Desk', statusBarStyle: 'default', startupImage: [...startupImages] },
  };
}

/** The desk keeps to the safe area as a browser page does: it does not ask for the whole screen. */
export const DESK_VIEWPORT: Viewport = { themeColor: APP_ROOM };

/** A SHA-256 certificate fingerprint as Android prints it: 32 bytes, upper-case hex, colon-separated. */
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * The signing certificates the app may carry, from the deployment (`ANDROID_APP_CERTS`, comma-separated): Google Play's
 * app-signing key, and the upload key for a build installed by hand. A value that is not a fingerprint is dropped, never
 * published, so a typo can only leave the app with its browser bar — it can never vouch for someone else's app.
 */
export function appCertificates(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const value = part.trim().toUpperCase();
    if (FINGERPRINT.test(value)) seen.add(value);
  }
  return [...seen];
}

/**
 * The Digital Asset Links statement: this host lets the app with these certificates open its pages as its own, and
 * share its sign-in. With no certificate it states nothing (`[]`), which is the same as no file.
 */
export function assetLinks(certificates: readonly string[]): unknown[] {
  if (certificates.length === 0) return [];
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
      target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [...certificates] },
    },
  ];
}
