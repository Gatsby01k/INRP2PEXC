'use client';

import { type PointerEvent, useSyncExternalStore } from 'react';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import s from './slip.module.css';

/** A phone held in the hand: a finger for a pointer, and a screen one slip wide. */
const THUMB = '(pointer: coarse) and (max-width: 639px)';

function subscribe(changed: () => void): () => void {
  const query = window.matchMedia(THUMB);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

/** Whether amounts are typed on the window's own keys. Anywhere else a real keyboard does it better. */
export const useThumb = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(THUMB).matches, () => false);

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** The window's number keys. `point` puts a decimal point where the double nought is, for a price. */
export function Keypad({ words, point, onKey, onDelete }: { words: ExchangeWords['form']; point: boolean; onKey: (key: string) => void; onDelete: () => void }) {
  const press = (act: () => void) => () => {
    try {
      navigator.vibrate?.(6);
    } catch {
      // A phone that refuses to vibrate types just as well.
    }
    act();
  };
  // The caret stays in the field: a key takes the press without taking the focus.
  const keep = (e: PointerEvent) => e.preventDefault();
  return (
    <div className={s.pad} role="group" aria-label={words.pad}>
      {[...DIGITS, point ? '.' : '00', '0'].map((k) => (
        <button key={k} type="button" className={s.padKey} onPointerDown={keep} onClick={press(() => onKey(k))}>
          {k}
        </button>
      ))}
      <button type="button" className={s.padKey} aria-label={words.clear} onPointerDown={keep} onClick={press(onDelete)}>
        <svg width="30" height="24" viewBox="0 0 30 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10 4h15a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H10L3 12zM14.5 9l6 6M20.5 9l-6 6" />
        </svg>
      </button>
    </div>
  );
}
