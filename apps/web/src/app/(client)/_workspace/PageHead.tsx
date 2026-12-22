import type { ReactNode } from 'react';
import { Sign, wordsOf } from '../../../components/window/Sign.tsx';
import g from '../../../components/window/sign.module.css';
import styles from '../shell.module.css';
import { Hint } from './Hint.tsx';

/** Every workspace page opens with its heading, so a full load holds its first paint until this has been read (`layout.tsx`). */
export const PAGE_HEAD_ID = 'page-head';

/**
 * A page's heading: the sign over the counter, its name in lights (DECISIONS D-47). Beside the name are the way back,
 * the number or the place the page is about (`eyebrow`), and its state (`status`); its own keys (`aside`) stand after
 * the sign, and under it is the ledge the page's papers hang from, with the labels of a counter's sections in its rail
 * (`rail`).
 *
 * A page says what is happening, not what the page is for: a `lede` given as words is kept one tap away, on the ring
 * (`Hint`), and only a lede that carries the page's state (anything but a string) is printed. Where Bhai's window takes
 * the sign's place, this is the page's name for a reader (`shell.module.css`, `[data-window]`).
 */
export function PageHead({
  eyebrow,
  back,
  title,
  status,
  lede,
  aside,
  rail,
}: {
  eyebrow?: ReactNode;
  back?: { readonly href: string; readonly label: string };
  title: ReactNode;
  status?: ReactNode;
  lede?: ReactNode;
  aside?: ReactNode;
  rail?: ReactNode;
}) {
  const about =
    typeof lede === 'string' ? (
      <Hint tone="field" label={`About ${wordsOf(title)}`}>
        {lede}
      </Hint>
    ) : null;
  return (
    <header id={PAGE_HEAD_ID} className={`${g.ledge} ${styles.pageHead}`}>
      <Sign
        name={title}
        back={back}
        side={
          eyebrow || status || about ? (
            <>
              {eyebrow}
              {status}
              {about}
            </>
          ) : null
        }
      />
      {aside ? <div className={styles.pageHeadAside}>{aside}</div> : null}
      {lede && typeof lede !== 'string' ? <div className={styles.lede}>{lede}</div> : null}
      {rail}
    </header>
  );
}
