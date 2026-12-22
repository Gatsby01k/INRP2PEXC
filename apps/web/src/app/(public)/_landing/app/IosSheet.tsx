import w from '../../../../components/window/window.module.css';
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
  return (
    <div id={IOS_SHEET_ID} popover="auto" className={styles.sheet} role="dialog" aria-labelledby={`${IOS_SHEET_ID}-title`}>
      <p id={`${IOS_SHEET_ID}-title`}>{ios.title}</p>
      <ol>
        {ios.steps.map((step, i) => {
          const Glyph = STEP_GLYPHS[i];
          return (
            <li key={step}>
              {Glyph && <Glyph />}
              {step}
            </li>
          );
        })}
      </ol>
      <a className={w.key} href={`${appOrigin}/`}>
        {ios.open}
      </a>
      <button type="button" className={w.text} popoverTarget={IOS_SHEET_ID} popoverTargetAction="hide">
        {ios.close}
      </button>
    </div>
  );
}
