import { Children, type CSSProperties, type ReactNode, isValidElement } from 'react';
import Link from 'next/link';
import { canLight } from '../../app/(public)/_landing/led/font.ts';
import { Dots, dotsWide } from './Dots.tsx';
import g from './sign.module.css';

const ROWS = 9;
/** Longer than this a name is set in type: its dots would be too small to read as light on a phone. */
const LONGEST = 30;
const DEVANAGARI = /[\u0900-\u097f]/;

/**
 * The sign over a counter: the page's name in lights, the way back inside it, and beside the name its number, its state
 * and the ring that explains it. The heading of the page is in it, for a reader and for a search engine.
 */
export function Sign({ name, back, side, as: Name = 'h1' }: { name: ReactNode; back?: { readonly href: string; readonly label: string } | undefined; side?: ReactNode; as?: 'h1' | 'p' }) {
  return (
    <div className={g.sign}>
      {back ? (
        <Link href={back.href} className={g.back} aria-label={back.label}>
          <svg width="24" height="24" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16.5 4.5L8 13l8.5 8.5" />
          </svg>
        </Link>
      ) : null}
      <Name className={g.name}>
        <SignLights text={wordsOf(name)} />
      </Name>
      {side ? <div className={g.side}>{side}</div> : null}
    </div>
  );
}

/**
 * A name in lights: in dots where the robot's LED face has its letters, and in lit type where it does not (Hindi, an
 * accent) or where it is too long for them. A reader gets the words either way.
 */
export function SignLights({ text }: { text: string }) {
  const shown = text.trim().replace(/[–—]/g, '-').replace(/[“”"]/g, '');
  if (shown.length > LONGEST || !canLight(shown)) {
    return (
      <span className={g.words} {...(DEVANAGARI.test(text) ? { lang: 'hi' } : {})}>
        {text}
      </span>
    );
  }
  const cols = dotsWide(shown);
  return (
    <span className={g.dots} style={{ aspectRatio: `${cols} / ${ROWS}`, '--cols': cols } as CSSProperties}>
      <Dots text={shown} cols={cols} rows={ROWS} small />
      <span className="ix-visually-hidden">{text}</span>
    </span>
  );
}

/** The words inside a heading that was written as more than one piece. */
export function wordsOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((n) => (typeof n === 'string' || typeof n === 'number' ? String(n) : isValidElement<{ children?: ReactNode }>(n) ? wordsOf(n.props.children) : ''))
    .join('');
}
