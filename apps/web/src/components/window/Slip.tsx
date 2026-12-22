import type { CSSProperties, ComponentProps, ReactNode } from 'react';
import styles from './window.module.css';

/** A slip of paper under the window. `zig` is the colour of its torn bottom edge when its last part is not plain paper. */
export function Slip({ children, className, edge = 'zig', tone, ...rest }: ComponentProps<'section'> & { edge?: 'zig' | 'none'; tone?: 'hatch' | 'pink' | undefined }) {
  return (
    <section {...rest} className={`${styles.slip} ${className ?? ''}`}>
      {children}
      {edge === 'zig' ? <span className={styles.zig} style={tone ? ({ '--zig': tone === 'pink' ? 'var(--pink)' : '#f5eee2' } as CSSProperties) : undefined} aria-hidden="true" /> : null}
    </section>
  );
}

/** One printed line of a slip: when, what happened, and the ink tick or the live dot. `next` is printed, not yet true. */
export function Line({ time, dateTime, children, note, state = 'done', fresh = false }: { time: ReactNode; dateTime?: string | undefined; children: ReactNode; note?: ReactNode; state?: 'done' | 'live' | 'next' | 'plain'; fresh?: boolean }) {
  return (
    <li className={styles.line} data-state={state} data-new={fresh || undefined}>
      {dateTime ? <time dateTime={dateTime}>{time}</time> : <span className={styles.lineTime}>{time}</span>}
      <span>
        {state === 'next' ? children : <b>{children}</b>}
        {note ? <span className={styles.lineNote}>{note}</span> : null}
      </span>
      {state === 'done' ? <Tick /> : state === 'live' ? <span className={styles.dot} aria-hidden="true" /> : <span />}
    </li>
  );
}

/** The ink tick a hand leaves beside a line that has happened. */
export function Tick() {
  return (
    <svg className={styles.tick} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 13.5c2 1.5 3.5 3.5 4.5 5.5C10 13 14 7 21 3.5" />
    </svg>
  );
}

/**
 * A slip's number, in red, as a printed pad has it: the reference a deal is found by, without its letters — the day it was
 * written and its number that day. A phone's slip has room for the number alone; its day is on the lines under it.
 */
export function Serial({ of }: { of: string }) {
  const number = of.replace(/^[A-Z]+-/, '');
  const cut = number.lastIndexOf('-') + 1;
  return (
    <span className={styles.serial} title={of}>
      <span className="ix-visually-hidden">{of}</span>
      <span aria-hidden="true">
        {cut > 0 ? <span className={styles.serialDay}>{number.slice(0, cut)}</span> : null}
        {number.slice(cut)}
      </span>
    </span>
  );
}
