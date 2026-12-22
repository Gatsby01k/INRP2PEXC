'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { LangKey } from '../../../components/window/LangSwitch.tsx';
import w from '../../../components/window/window.module.css';
import { HTML_LANG } from '../../../i18n/lang.ts';
import { useWindow } from '../../../components/window/words.tsx';
import b from './board.module.css';

/**
 * A page of the workspace drawn as the window (DECISIONS D-47): Bhai over the sill, the slip under him, the keys under
 * the slip. On a wide screen what a phone keeps below hangs beside the slip as slips of their own. A slip whose keys open
 * Bhai says so with `data-ask`: a phone then leaves his own slip out.
 *
 * `data-window` turns the workspace's frame round it into the wall (`shell.module.css`).
 */
export function Board({ picture, rate, children, left, right, corner, pad }: { picture: ReactNode; rate?: ReactNode; children: ReactNode; left?: ReactNode; right?: ReactNode; corner?: ReactNode; pad?: string | undefined }) {
  const { lang } = useWindow();
  return (
    <main className={`${w.wall} ${b.board}`} lang={HTML_LANG[lang]} data-window="" data-pad={pad}>
      {picture}
      {corner}
      {rate}
      <div className={b.middle}>{children}</div>
      {left || right ? (
        <div className={b.sides}>
          {left ? <div className={b.left}>{left}</div> : null}
          {right ? <div className={b.right}>{right}</div> : null}
        </div>
      ) : null}
    </main>
  );
}

/** Over the window's own corners on a phone: the way back, and the language. */
export function Corner({ kind = 'back', href, onClick }: { kind?: 'back' | 'close'; href?: string; onClick?: () => void }) {
  const { lang, frame } = useWindow();
  const label = kind === 'close' ? frame.close : frame.back;
  const sign = (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={kind === 'close' ? 'M5.5 5.5l15 15M20.5 5.5l-15 15' : 'M16.5 4.5L8 13l8.5 8.5'} />
    </svg>
  );
  return (
    <div className={b.corner} data-corner="">
      {href ? (
        <Link href={href} aria-label={label}>
          {sign}
        </Link>
      ) : (
        <button type="button" onClick={onClick} aria-label={label}>
          {sign}
        </button>
      )}
      <LangKey lang={lang} label={frame.language} />
    </div>
  );
}
