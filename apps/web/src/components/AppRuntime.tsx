'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  ANDROID_APP_VERSION,
  APP_VERSION_COOKIE,
  UPDATE_LATER_KEY,
  appVersionOf,
  cookieValue,
  isAndroid,
  isAppleTouch,
  laterOf,
  offersUpdate,
  withoutAppVersion,
} from './app-runtime.ts';

const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

// Storage a browser refuses (a private window, a full disk) leaves the app as it is: "Not now" is then not kept.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* see read() */
  }
}

/** The page is the installed app: on a home screen, or the Android app. */
export function standalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** The app's version out of the page's address: the proxy has kept it, and it is no part of a link the person shares. */
function tidyAddress(): void {
  const clean = withoutAppVersion(window.location.href);
  if (clean !== null) window.history.replaceState(window.history.state, '', clean);
}

/**
 * The offline worker (`/sw.js`), for everyone on the client host — not only for whoever turned notifications on — so
 * the app never shows the browser's error page. Registered once the page has loaded and the phone is idle, so it
 * never competes with the page for the network or the processor.
 */
function registerWorker(): () => void {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return () => undefined;
  let idle: number | undefined;
  let timer: number | undefined;
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
  };
  const soon = () => {
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(register, { timeout: 4000 });
    else timer = window.setTimeout(register, 1500);
  };
  if (document.readyState === 'complete') soon();
  else window.addEventListener('load', soon, { once: true });
  return () => {
    window.removeEventListener('load', soon);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (timer !== undefined) window.clearTimeout(timer);
  };
}

/** The count on the app's icon: what is unread, on a home screen that shows one (an iPhone with notifications on, a desktop). */
function showUnread(count: number): void {
  const badge = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (typeof badge.setAppBadge !== 'function' || !standalone()) return;
  const done = count > 0 ? badge.setAppBadge(count) : badge.clearAppBadge?.();
  done?.catch(() => undefined);
}

/**
 * The page as an app, on every page of the client host: it keeps the offline worker, takes the Android app's version out
 * of the address, and — where the person's unread count is known — puts it on the app's icon. Draws nothing.
 */
export function AppRuntime({ unread }: { unread?: number }) {
  useEffect(() => {
    tidyAddress();
    return registerWorker();
  }, []);
  useEffect(() => {
    if (unread !== undefined) showUnread(unread);
  }, [unread]);
  return null;
}

function updateOffered(): boolean {
  return offersUpdate(
    {
      // The Android app's own window: Chrome's tabs share its cookie, but never run full-screen.
      app: isAndroid(navigator.userAgent) && standalone(),
      version: appVersionOf(cookieValue(document.cookie, APP_VERSION_COOKIE)),
      later: laterOf(read(UPDATE_LATER_KEY)),
    },
    Date.now(),
  );
}

/** Whether this is the window of an Android app older than the site's APK, and a way to put the update off a few days. */
export function useAppUpdate(): { offered: boolean; later: () => void } {
  const offered = useSyncExternalStore(subscribe, updateOffered, () => false);
  return {
    offered,
    later: () => {
      write(UPDATE_LATER_KEY, `${Date.now()}:${ANDROID_APP_VERSION}`);
      changed();
    },
  };
}

/** An iPhone or iPad in its browser — not yet on the home screen, where it can be added and where its notifications work. */
export function useIosBrowser(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isAppleTouch(navigator.userAgent, navigator.maxTouchPoints) && !standalone(),
    () => false,
  );
}
