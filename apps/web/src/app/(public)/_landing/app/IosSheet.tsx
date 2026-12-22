import { getImageProps } from 'next/image';
import icon from '../../../../../../../brand/app/icon-192.png';
import { APP_GET } from '../../../../content/site.ts';
import { STEP_GLYPHS } from './glyphs.tsx';
import { IOS_SHEET_ID } from './ids.ts';
import styles from './app.module.css';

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
          const Glyph = STEP_GLYPHS[i];
          return (
            <li key={step} className={styles.step}>
              <span className={styles.stepGlyph}>{Glyph && <Glyph />}</span>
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
