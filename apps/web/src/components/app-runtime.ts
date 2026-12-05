/**
 * The client host's pages as an installed app (ADR 0035): what a page knows about the app it is in, and the few things
 * it does for it — the offline worker, the count on the icon, the Android app's update. Pure: the proxy and the
 * browser both use it, and it holds nothing of the person's.
 */

/** The Android app's package name. Google Play keeps it forever: never change it. */
export const ANDROID_PACKAGE = 'com.inrp2p.app';

/**
 * The Android app's version code (`apps/android/app/build.gradle.kts`) of the file the public site offers
 * (`/download/inrp2p.apk`). An app older than this one is offered the update (ADR 0035 §2.7): raise it with every APK
 * published there.
 */
export const ANDROID_APP_VERSION = 4;

/**
 * The query parameter the Android app (1.2 and later) adds to every page of this host it opens — from its icon, a deal
 * link, the bank SMS check: its version code. The proxy keeps it (`APP_VERSION_COOKIE`); the page takes it out of its
 * address.
 */
export const APP_VERSION_PARAM = 'app-version';

/**
 * The cookie of the client host with the version of the Android app that last opened a page here, `0` for an app from
 * before 1.2, which never says it. A cookie, because only the proxy sees who opened the page: Android names the app as
 * the referrer of its first request alone, and the host's `no-referrer` drops it at the first redirect. Not secret, so
 * a page can read it; Chrome shares it with the app, so it counts only in the app's own window.
 */
export const APP_VERSION_COOKIE = 'inrp2p-app-version';
/** As long as a browser keeps any cookie: 400 days. Every page the app opens sets it again. */
export const APP_VERSION_MAX_AGE = 400 * 24 * 60 * 60;

/** localStorage: when the update was put off, and for which version. */
export const UPDATE_LATER_KEY = 'inrp2p.app-update-later';
/** How long "Not now" puts the update off. */
export const UPDATE_LATER_MS = 3 * 24 * 60 * 60 * 1000;

/** A version code as the app says it, or as the proxy kept it: a small whole number, nothing else. */
export function appVersionOf(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || !/^\d{1,4}$/.test(raw)) return null;
  return Number(raw);
}

/** The request is the Android app opening a page: Android names the app as its referrer, on that request only. */
export function fromAndroidApp(referer: string | null): boolean {
  return referer === `android-app://${ANDROID_PACKAGE}` || referer === `android-app://${ANDROID_PACKAGE}/`;
}

/**
 * What the proxy keeps for a request the Android app made: the version its address says, or `0` — every app from 1.2
 * says it on every page it opens, so one that does not is older.
 */
export function launchVersion(referer: string | null, search: URLSearchParams): number | null {
  if (!fromAndroidApp(referer)) return null;
  return appVersionOf(search.get(APP_VERSION_PARAM)) ?? 0;
}

/** One cookie's value from a `Cookie` header or `document.cookie`. */
export function cookieValue(cookies: string, name: string): string | null {
  for (const part of cookies.split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

/** The page's address without the app's version, when it has one: it is the proxy's to keep, not the person's to share. */
export function withoutAppVersion(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has(APP_VERSION_PARAM)) return null;
  url.searchParams.delete(APP_VERSION_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Whether to offer the update: in the Android app's own window (`app`: Android, full-screen), when the app that opens
 * pages here is older than the site's file, and the person has not put it off in the last few days. A phone where the
 * app never opened a page (`version` null) is offered nothing.
 */
export function offersUpdate(state: { app: boolean; version: number | null; later: { at: number; version: number } | null }, now: number): boolean {
  if (!state.app || state.version === null || state.version >= ANDROID_APP_VERSION) return false;
  return !(state.later && state.later.version === ANDROID_APP_VERSION && now - state.later.at < UPDATE_LATER_MS);
}

/** "Not now", as kept: when, and for which version of the app. */
export function laterOf(raw: string | null): { at: number; version: number } | null {
  if (!raw) return null;
  const [at, version] = raw.split(':').map(Number);
  return Number.isFinite(at) && Number.isFinite(version) ? { at: at!, version: version! } : null;
}

/** An iPhone or an iPad (which says it is a Mac, and gives itself away by its touch screen). */
export function isAppleTouch(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** An Android phone or tablet. */
export function isAndroid(userAgent: string): boolean {
  return /Android/.test(userAgent);
}
