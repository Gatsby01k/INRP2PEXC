'use client';

import { MarkSign } from '../../../../components/window/Stamp.tsx';
import w from '../../../../components/window/window.module.css';
import { APP_GET, APP_PATHS } from '../../../../content/site.ts';
import { IOS_SHEET_ID } from './ids.ts';
import { useAppReach } from './useAppReach.ts';
import styles from './app.module.css';

/**
 * The app's offer on the guides and the game's pages (ADR 0035): a slip at the foot of a phone's screen — Android's
 * file, or the iPhone's steps — once the visitor is past the first screen, until they get it or put it away. The home
 * page draws its own, in the page's language (`(home)/_home/HomeApp.tsx`).
 */
export function AppReach({ appOrigin }: { appOrigin: string }) {
  const { device, shown, putAway } = useAppReach(`${appOrigin}/`);
  if (!device) return null;

  const { banner } = APP_GET;
  return (
    <div className={styles.banner} data-shown={shown || undefined} role="region" aria-label={banner.title} data-testid="app-banner">
      <MarkSign />
      <p>
        <b>{banner.title}</b>
        <span>{banner.body}</span>
      </p>
      {device === 'android' ? (
        <a className={w.key} data-size="sm" href={APP_PATHS.apk} download="INRP2P.apk" data-app-get="banner-android">
          {banner.get}
        </a>
      ) : (
        <button type="button" className={w.key} data-size="sm" popoverTarget={IOS_SHEET_ID} data-app-get="banner-iphone">
          {banner.get}
        </button>
      )}
      <button type="button" className={styles.later} onClick={putAway} aria-label={banner.close}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}
