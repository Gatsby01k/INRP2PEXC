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
import { MANIFEST_PATH } from './surface.ts';

/** The Android app's package name. Google Play keeps it forever: never change it. */
export const ANDROID_PACKAGE = 'com.inrp2p.app';

/** The app's colours: the workspace's room behind the status bar, the mark's orange behind the launch screen. */
export const APP_ROOM = '#faf8f5';
export const APP_ORANGE = '#f04e23';

/**
 * What every page of the client host says about the app: its manifest, its name on an iPhone's home screen, and the
 * colour of the bar above it. The workspace, the sign-in and the trader's way in carry it — the pages a person can be on
 * when the phone offers to install.
 */
export const APP_METADATA: Metadata = {
  manifest: MANIFEST_PATH,
  appleWebApp: { capable: true, title: 'INRP2P', statusBarStyle: 'default' },
};
export const APP_VIEWPORT: Viewport = { themeColor: APP_ROOM };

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
    theme_color: APP_ROOM,
    categories: ['finance'],
    icons: [
      { src: icons.any192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: icons.any512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: icons.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Exchange', url: '/exchange', icons: [{ src: icons.any192, sizes: '192x192', type: 'image/png' }] },
      { name: 'History', url: '/history', icons: [{ src: icons.any192, sizes: '192x192', type: 'image/png' }] },
    ],
    related_applications: [{ platform: 'play', id: ANDROID_PACKAGE, url: `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}` }],
    prefer_related_applications: playListed,
  };
}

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
