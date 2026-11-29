'use client';

import { useEffect, useState } from 'react';
import { getImageProps } from 'next/image';
import icon from '../../../../../../../brand/app/icon-192.png';
import { APP_GET, APP_PATHS } from '../../../../content/site.ts';
import { IOS_SHEET_ID } from './ids.ts';
import styles from './app.module.css';

type Device = 'android' | 'ios' | 'other';

/** Remembered on this phone for a fortnight once the banner is put away: asked once, not on every page. */
const DISMISS_KEY = 'inrp2p:app-banner';
const DISMISS_MS = 14 * 24 * 60 * 60 * 1000;

function deviceOf(): Device {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  // iPadOS asks for the desktop site and calls itself a Mac; its touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}

/** Already the app: installed and opened from the home screen, or inside the Android app itself. */
function inApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://');
}

function dismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

/**
 * The app's one island on the public site (ADR 0035), in the shell of every page. It tells the app section which phone
 * this is (`data-device`), so that phone's way comes first; starts the section's notifications when it is in view; and on
 * a phone, once the visitor is past the first screen, offers the app in a small banner at the bottom — Android's file,
 * or the iPhone's steps — until they get it or put the banner away. Where a browser has no popovers, "Add to iPhone"
 * goes straight to the workspace instead.
 */
export function AppReach({ appOrigin }: { appOrigin: string }) {
  const [device, setDevice] = useState<Device>('other');
  const [shown, setShown] = useState(false);
  const [gone, setGone] = useState(true);

  useEffect(() => {
    const d = deviceOf();
    setDevice(d);
    const section = document.getElementById('app');
    if (section) section.dataset.device = d;

    // The notifications on the section's phone arrive when the phone is on screen, once.
    const phone = section?.querySelector('[data-app-phone]');
    let live: IntersectionObserver | undefined;
    if (section && phone && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Held back until then; without this script (or with less motion) they are simply there.
      section.dataset.armed = '';
      live = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            section.dataset.live = '';
            live?.disconnect();
          }
        },
        { threshold: 0.35 },
      );
      live.observe(phone);
    }

    // No popovers (an old browser): the iPhone's way is the workspace itself, opened here.
    const noPopover = !('popover' in HTMLElement.prototype);
    const fallback = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest(`[popovertarget="${IOS_SHEET_ID}"]`);
      if (target) window.location.href = `${appOrigin}/`;
    };
    if (noPopover) document.addEventListener('click', fallback);

    if (d === 'other' || inApp() || dismissed()) {
      return () => {
        live?.disconnect();
        if (noPopover) document.removeEventListener('click', fallback);
      };
    }

    // The banner: past the first screen, and never over the section that already offers the same thing.
    setGone(false);
    let sectionInView = false;
    const watch = section
      ? new IntersectionObserver((entries) => {
          sectionInView = entries.some((e) => e.isIntersecting);
          decide();
        })
      : undefined;
    if (section) watch?.observe(section);
    function decide() {
      setShown(window.scrollY > window.innerHeight * 0.6 && !sectionInView);
    }
    let frame = 0;
    const onScroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          decide();
        });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    decide();
    return () => {
      live?.disconnect();
      watch?.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
      if (noPopover) document.removeEventListener('click', fallback);
    };
  }, [appOrigin]);

  if (gone || device === 'other') return null;

  const { banner } = APP_GET;
  const { props: iconProps } = getImageProps({ src: icon, alt: '', width: 40, height: 40 });
  const close = () => {
    setGone(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // A private window keeps nothing: the banner simply comes back next time.
    }
  };
  return (
    <div className={styles.banner} data-shown={shown || undefined} role="region" aria-label={banner.title} data-testid="app-banner">
      <img {...iconProps} className={styles.bannerIcon} />
      <span className={styles.bannerText}>
        <b>{banner.title}</b>
        <small>{banner.body}</small>
      </span>
      {device === 'android' ? (
        <a className={styles.bannerGet} href={APP_PATHS.apk} download="INRP2P.apk" data-app-get="banner-android">
          {banner.get}
        </a>
      ) : (
        <button type="button" className={styles.bannerGet} popoverTarget={IOS_SHEET_ID} data-app-get="banner-iphone">
          {banner.get}
        </button>
      )}
      <button type="button" className={styles.bannerClose} onClick={close} aria-label={banner.close}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="m6 6 8 8M14 6l-8 8" />
        </svg>
      </button>
    </div>
  );
}
