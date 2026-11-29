import { getImageProps } from 'next/image';
import icon from '../../../../../../../brand/app/icon-192.png';
import { APP_GET } from '../../../../content/site.ts';
import { IOS_SHEET_ID } from './ids.ts';
import styles from './app.module.css';

type Glyph = { className?: string | undefined };

/** Android's robot head, drawn as a plain glyph: it names the platform, it is not a store badge. */
export function AndroidGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.6 18.6a9.4 9.4 0 0 1 18.8 0Z" fill="currentColor" stroke="none" />
      <path d="M7.1 10.9 5.1 7.6M16.9 10.9l2-3.3" strokeWidth="1.9" />
      <circle cx="8.3" cy="15" r="1.25" fill="var(--glyph-eye, #fff)" stroke="none" />
      <circle cx="15.7" cy="15" r="1.25" fill="var(--glyph-eye, #fff)" stroke="none" />
    </svg>
  );
}

/** The share button as Safari draws it: a box with an arrow out of its top. */
export function ShareGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5v11M8.3 7.2 12 3.5l3.7 3.7M8 10.5H6.8a1.8 1.8 0 0 0-1.8 1.8v6.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-6.4a1.8 1.8 0 0 0-1.8-1.8H16" />
    </svg>
  );
}

function CompassGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.4 8.6-2.1 4.7-4.7 2.1 2.1-4.7Z" />
    </svg>
  );
}

function AddGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

const STEP_GLYPHS = [CompassGlyph, ShareGlyph, AddGlyph];

/**
 * How INRP2P gets onto an iPhone: Safari adds the workspace to the home screen, where it opens full-screen with its own
 * icon (the client host's manifest). A native popover — it opens and closes with no script, and is drawn as a sheet
 * from the bottom of a phone. Its first step is a link: the workspace, opened in the browser that will add it.
 */
export function IosSheet({ appOrigin }: { appOrigin: string }) {
  const { ios } = APP_GET;
  const { props: iconProps } = getImageProps({ src: icon, alt: '', width: 48, height: 48 });
  return (
    <div id={IOS_SHEET_ID} popover="auto" className={styles.sheet} role="dialog" aria-labelledby={`${IOS_SHEET_ID}-title`}>
      <span className={styles.sheetGrip} aria-hidden="true" />
      <p id={`${IOS_SHEET_ID}-title`} className={styles.sheetTitle}>
        <img {...iconProps} className={styles.sheetIcon} />
        {ios.title}
      </p>
      <ol className={styles.steps}>
        {ios.steps.map((step, i) => {
          const Glyph = STEP_GLYPHS[i] ?? AddGlyph;
          return (
            <li key={step} className={styles.step}>
              <span className={styles.stepGlyph}>
                <Glyph />
              </span>
              {step}
            </li>
          );
        })}
      </ol>
      <a className={styles.sheetOpen} href={`${appOrigin}/`}>
        {ios.open}
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7.5 4.5 13 10l-5.5 5.5" />
        </svg>
      </a>
      <button type="button" className={styles.sheetClose} popoverTarget={IOS_SHEET_ID} popoverTargetAction="hide">
        {ios.close}
      </button>
    </div>
  );
}
