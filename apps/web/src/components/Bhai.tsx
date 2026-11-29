import { Fragment } from 'react';
import styles from './bhai.module.css';

/** The robot's name (owner's choice, 2026-11-28): Hinglish for "bro" — the one who has your back in a deal. */
export const BHAI = 'Bhai';

/**
 * Bhai's name, as a character's in a game: on the robot's own black glass, its LED lit. On the home page it hangs from
 * the robot's antenna like a pennant; anywhere else it names whoever speaks. Decorative where the robot is.
 */
export function BhaiTag({ className, note }: { className?: string | undefined; note?: string | undefined }) {
  return (
    <span className={`${styles.tag}${className ? ` ${className}` : ''}`}>
      <i className={styles.led} aria-hidden="true" />
      <span className={styles.name}>{BHAI}</span>
      {note ? <span className={styles.note}>{note}</span> : null}
    </span>
  );
}

/**
 * A line Bhai says, on a page without the workspace — the same dialogue as in it (`(client)/_robot/RobotSays.tsx`): a
 * white bubble, his name tab over its corner, the words arriving one after another once it is in view. Rendered on the
 * server; nothing runs in the browser. `tail` is the side the robot stands on.
 */
export function BhaiLine({ lines, tail = 'right', className }: { lines: readonly string[]; tail?: 'right' | 'left' | 'none'; className?: string | undefined }) {
  const [lead, ...rest] = lines;
  let n = 0;
  const words = (text: string) =>
    text.split(/\s+/).filter(Boolean).map((w) => (
      <Fragment key={n}>
        <span className={styles.w} style={{ ['--w' as string]: n++ }}>
          {w}
        </span>{' '}
      </Fragment>
    ));
  return (
    <div className={`${styles.line}${className ? ` ${className}` : ''}`} data-tail={tail}>
      <BhaiTag className={styles.lineTag} />
      <p className={styles.text}>
        {lead ? <span className={styles.lead}>{words(lead)}</span> : null}
        {rest.map((l, i) => (
          <span key={i} className={styles.more}>
            {words(l)}
          </span>
        ))}
      </p>
    </div>
  );
}
