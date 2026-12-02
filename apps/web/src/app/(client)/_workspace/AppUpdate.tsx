'use client';

import { useAppUpdate } from '../../../components/AppRuntime.tsx';
import shell from '../shell.module.css';
import styles from './app-update.module.css';

/**
 * ADR 0035 §2.7: the Android app installed from the site has no store to update it, so the app itself says when the
 * site has a newer one — in the app only, never in a browser tab — with the file one tap away. "Not now" puts it off
 * for a few days; it comes back until the app is new.
 */
export function AppUpdate({ apk }: { apk: string }) {
  const update = useAppUpdate();
  if (!update.offered) return null;
  return (
    <aside className={styles.update} aria-labelledby="app-update-title" data-testid="app-update">
      <span className={styles.tile} aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          <path d="M12 4.5v10m-4-4 4 4 4-4M6 19.5h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <p className={styles.text}>
        <b id="app-update-title">A new version of the app is here</b>
        <span>Opens faster, and puts the USDT rate on your home screen.</span>
      </p>
      <span className={styles.actions}>
        <a className={shell.action} data-size="sm" href={apk}>
          Update
        </a>
        <button type="button" className={styles.later} onClick={update.later}>
          Not now
        </button>
      </span>
    </aside>
  );
}
