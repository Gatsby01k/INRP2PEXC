'use client';

import { useEffect, useState } from 'react';
import { DEAL_END } from '../bar/marks.ts';
import { IOS_SHEET_ID } from './ids.ts';

type Device = 'android' | 'ios';

/** Remembered on this phone for a fortnight once the offer is put away: asked once, not on every page. */
const DISMISS_KEY = 'inrp2p:app-banner';
const DISMISS_MS = 14 * 24 * 60 * 60 * 1000;

function deviceOf(): Device | null {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  // iPadOS asks for the desktop site and calls itself a Mac; its touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return null;
}

/** Already the app: installed and opened from the home screen, or inside the Android app itself. */
function inApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://');
}

function putAwayLately(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

/**
 * The app's offer on the public site (ADR 0035), without its look: which phone to offer it to — none on a computer,
 * inside the app, or for a fortnight after it was put away — and whether it shows now: past the first screen, and never
 * over the page's own app part (`#app`), which already says the same. On a page that keeps a deal at the foot of the
 * screen (`bar/DealBar.tsx`, D-52) the deal has that place first: the app is offered from the end of the page's paper on.
 * Where a browser has no popovers, "Add to iPhone" goes straight to the workspace (`workspace`) instead.
 */
export function useAppReach(workspace: string): { readonly device: Device | null; readonly shown: boolean; readonly putAway: () => void } {
  const [device, setDevice] = useState<Device | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    // No popovers (an old browser): the iPhone's way is the workspace itself, opened here.
    if ('popover' in HTMLElement.prototype) return undefined;
    const open = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest(`[popovertarget="${IOS_SHEET_ID}"]`)) window.location.href = workspace;
    };
    document.addEventListener('click', open);
    return () => document.removeEventListener('click', open);
  }, [workspace]);

  useEffect(() => {
    const phone = deviceOf();
    if (!phone || inApp() || putAwayLately()) return undefined;
    setDevice(phone);
    let ownPart = false;
    let frame = 0;
    const decide = () => {
      frame = 0;
      // Looked up each time: this offer stays while the page under it changes.
      const end = document.querySelector(`[${DEAL_END}]`)?.getBoundingClientRect();
      // A wide page hangs its parts on the wall and draws no end of paper: there the screenful counts, as anywhere else.
      const reached = end?.width ? end.top < window.innerHeight : window.scrollY > window.innerHeight * 0.6;
      setShown(reached && !ownPart);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(decide);
    };
    const section = document.getElementById('app');
    const watch = section
      ? new IntersectionObserver((entries) => {
          ownPart = entries.some((e) => e.isIntersecting);
          decide();
        })
      : null;
    if (section) watch?.observe(section);
    window.addEventListener('scroll', onScroll, { passive: true });
    decide();
    return () => {
      watch?.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  const putAway = () => {
    setDevice(null);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // A private window keeps nothing: the offer simply comes back next time.
    }
  };
  return { device, shown, putAway };
}
