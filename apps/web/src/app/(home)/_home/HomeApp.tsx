'use client';

import type { ReactNode } from 'react';
import w from '../../../components/window/window.module.css';
import { APP_PATHS } from '../../../content/site.ts';
import type { HomeWords } from '../../../content/window/home.ts';
import { IOS_SHEET_ID } from '../../(public)/_landing/app/ids.ts';
import { useAppReach } from '../../(public)/_landing/app/useAppReach.ts';
import h from './home.module.css';

/** The app, offered on a slip at the foot of a phone's screen once the window is behind you, until it is taken or put away. */
export function HomeAppOffer({ words, workspace, children }: { words: HomeWords['app']; workspace: string; children: ReactNode }) {
  const { device, shown, putAway } = useAppReach(workspace);
  if (!device) return null;
  const { line, get, later } = words.offer;
  return (
    <div className={h.appSlip} data-shown={shown || undefined} role="region" aria-label={line} data-testid="app-banner">
      {children}
      <p>
        <b>{words.title}</b>
        <span>{line}</span>
      </p>
      {device === 'android' ? (
        <a className={w.key} data-size="sm" href={APP_PATHS.apk} download="INRP2P.apk" data-app-get="banner-android">
          {get}
        </a>
      ) : (
        <button type="button" className={w.key} data-size="sm" popoverTarget={IOS_SHEET_ID} data-app-get="banner-iphone">
          {get}
        </button>
      )}
      <button type="button" className={h.later} onClick={putAway} aria-label={later}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}
