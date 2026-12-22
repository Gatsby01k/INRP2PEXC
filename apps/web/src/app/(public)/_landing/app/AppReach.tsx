'use client';

import { getImageProps } from 'next/image';
import icon from '../../../../../../../brand/app/icon-192.png';
import { APP_GET, APP_PATHS } from '../../../../content/site.ts';
import { IOS_SHEET_ID } from './ids.ts';
import { useAppReach } from './useAppReach.ts';
import styles from './app.module.css';

/**
 * The app's offer on the guides and the traders' pages (ADR 0035): a small banner at the bottom of a phone — Android's
 * file, or the iPhone's steps — once the visitor is past the first screen, until they get it or put it away. The home
 * page draws its own (`(home)/_home/HomeApp.tsx`).
 */
export function AppReach({ appOrigin }: { appOrigin: string }) {
  const { device, shown, putAway } = useAppReach(`${appOrigin}/`);
  if (!device) return null;

  const { banner } = APP_GET;
  const { props: iconProps } = getImageProps({ src: icon, alt: '', width: 40, height: 40 });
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
      <button type="button" className={styles.bannerClose} onClick={putAway} aria-label={banner.close}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="m6 6 8 8M14 6l-8 8" />
        </svg>
      </button>
    </div>
  );
}
