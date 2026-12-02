import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_APP_VERSION,
  APP_VERSION_COOKIE,
  UPDATE_LATER_MS,
  appVersionOf,
  cookieValue,
  fromAndroidApp,
  isAndroid,
  isAppleTouch,
  laterOf,
  launchVersion,
  offersUpdate,
  withoutAppVersion,
} from '../src/components/app-runtime.ts';

const NOW = Date.UTC(2026, 11, 2, 12);
const APP = 'android-app://com.inrp2p.app/';

describe('which app opened the page (ADR 0035 §2.7)', () => {
  it('offers the APK the site actually serves: the version the Android build says', () => {
    const gradle = readFileSync(new URL('../../android/app/build.gradle.kts', import.meta.url), 'utf8');
    expect(Number(/versionCode = (\d+)/.exec(gradle)?.[1])).toBe(ANDROID_APP_VERSION);
  });

  it('knows the app by the referrer Android gives its request, and nothing else by it', () => {
    expect(fromAndroidApp(APP)).toBe(true);
    expect(fromAndroidApp('android-app://com.inrp2p.app')).toBe(true);
    expect(fromAndroidApp('android-app://com.inrp2p.app.fake/')).toBe(false);
    expect(fromAndroidApp('https://app.inrp2p.com/')).toBe(false);
    expect(fromAndroidApp(null)).toBe(false);
  });

  it('keeps the version the app says — and 0 for an app from before 1.2, which says none', () => {
    expect(launchVersion(APP, new URLSearchParams('app-version=3'))).toBe(3);
    expect(launchVersion(APP, new URLSearchParams('next=%2Ftrades%2FT-1'))).toBe(0);
    expect(launchVersion(APP, new URLSearchParams('app-version=%3Cscript%3E'))).toBe(0);
    // A link that only says it, from anywhere else, is kept nowhere.
    expect(launchVersion('https://t.me/', new URLSearchParams('app-version=1'))).toBeNull();
    expect(launchVersion(null, new URLSearchParams('app-version=1'))).toBeNull();
  });

  it('takes the version out of the page’s address, and leaves the rest as it was', () => {
    expect(withoutAppVersion('https://app.inrp2p.com/exchange?app-version=3')).toBe('/exchange');
    expect(withoutAppVersion('https://app.inrp2p.com/trades/T-1?side=buy&app-version=3#bank-sms=abc')).toBe('/trades/T-1?side=buy#bank-sms=abc');
    expect(withoutAppVersion('https://app.inrp2p.com/exchange?side=buy')).toBeNull();
  });

  it('finds the version the proxy kept among the page’s cookies', () => {
    expect(cookieValue(`a=1; ${APP_VERSION_COOKIE}=3; b=2`, APP_VERSION_COOKIE)).toBe('3');
    expect(cookieValue(`x${APP_VERSION_COOKIE}=9; ${APP_VERSION_COOKIE}x=8`, APP_VERSION_COOKIE)).toBeNull();
    expect(cookieValue('', APP_VERSION_COOKIE)).toBeNull();
  });

  it('reads a version code and nothing else', () => {
    expect(appVersionOf('3')).toBe(3);
    expect(appVersionOf('0')).toBe(0);
    expect(appVersionOf('-1')).toBeNull();
    expect(appVersionOf('3.1')).toBeNull();
    expect(appVersionOf('12345')).toBeNull();
    expect(appVersionOf(null)).toBeNull();
  });
});

describe('the update offer', () => {
  const app = { app: true, later: null };

  it('is made in the window of an Android app older than the site’s file, and only there', () => {
    expect(offersUpdate({ ...app, version: ANDROID_APP_VERSION - 1 }, NOW)).toBe(true);
    expect(offersUpdate({ ...app, version: 0 }, NOW)).toBe(true);
    expect(offersUpdate({ ...app, version: ANDROID_APP_VERSION }, NOW)).toBe(false);
    // The app never opened a page in this browser: nothing to update.
    expect(offersUpdate({ ...app, version: null }, NOW)).toBe(false);
    // Chrome's own tab shares the app's cookie, and is offered nothing.
    expect(offersUpdate({ ...app, app: false, version: 0 }, NOW)).toBe(false);
  });

  it('waits a few days after "Not now", and comes back for a newer file', () => {
    const old = ANDROID_APP_VERSION - 1;
    expect(offersUpdate({ app: true, version: old, later: { at: NOW - 60_000, version: ANDROID_APP_VERSION } }, NOW)).toBe(false);
    expect(offersUpdate({ app: true, version: old, later: { at: NOW - UPDATE_LATER_MS - 1, version: ANDROID_APP_VERSION } }, NOW)).toBe(true);
    expect(offersUpdate({ app: true, version: old, later: { at: NOW - 60_000, version: ANDROID_APP_VERSION - 1 } }, NOW)).toBe(true);
  });

  it('reads "Not now" as it was kept', () => {
    expect(laterOf(`${NOW}:3`)).toEqual({ at: NOW, version: 3 });
    expect(laterOf('garbage')).toBeNull();
    expect(laterOf(null)).toBeNull();
  });
});

describe('the phone', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1';
  const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15';
  const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/133.0 Mobile Safari/537.36';

  it('tells an iPhone by its name, an iPad by its touch screen, and an Android phone apart from both', () => {
    expect(isAppleTouch(IPHONE, 5)).toBe(true);
    expect(isAppleTouch(IPAD, 5)).toBe(true);
    expect(isAppleTouch(IPAD, 0)).toBe(false);
    expect(isAppleTouch(PIXEL, 5)).toBe(false);
    expect(isAndroid(PIXEL)).toBe(true);
    expect(isAndroid(IPHONE)).toBe(false);
  });
});
