'use client';

import { useAppUpdate } from '../../../components/AppRuntime.tsx';
import w from '../../../components/window/window.module.css';
import { APP_WORDS } from '../../../content/window/app.ts';
import { HTML_LANG, type Lang } from '../../../i18n/lang.ts';
import styles from './app-update.module.css';

/**
 * ADR 0035 §2.7: the Android app installed from the site has no store to update it, so the app itself says when the
 * site has a newer one — in the app only, never in a browser tab — with the file one tap away. "Not now" puts it off
 * for a few days; it comes back until the app is new.
 */
export function AppUpdate({ apk, lang = 'en' }: { apk: string; lang?: Lang }) {
  const update = useAppUpdate();
  if (!update.offered) return null;
  const x = APP_WORDS[lang].update;
  return (
    <aside className={`${w.kit} ${styles.update}`} lang={HTML_LANG[lang]} aria-labelledby="app-update-title" data-testid="app-update">
      <p>
        <b id="app-update-title">{x.title}</b>
        {x.body}
      </p>
      <a className={w.key} data-tone="black" data-size="sm" href={apk}>
        {x.key}
      </a>
      <button type="button" className={w.text} onClick={update.later}>
        {x.later}
      </button>
    </aside>
  );
}
