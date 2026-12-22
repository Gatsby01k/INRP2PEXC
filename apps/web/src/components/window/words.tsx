'use client';

import { type ReactNode, createContext, useContext } from 'react';
import type { FrameWords } from '../../content/window/frame.ts';
import type { Lang } from '../../i18n/lang.ts';

/** The language a window page is in, and the words every one of its parts shares. */
export interface WindowWords {
  readonly lang: Lang;
  readonly frame: FrameWords;
  /** India plays today: Bhai is at his window in the kit (ADR 0050). */
  readonly inKit: boolean;
}

const Words = createContext<WindowWords | null>(null);

/** The server gives a page its words in the one language it is read in; the other two are never sent. */
export function WindowLang({ lang, frame, inKit, children }: WindowWords & { children: ReactNode }) {
  return <Words.Provider value={{ lang, frame, inKit }}>{children}</Words.Provider>;
}

/** The language alone, for a part that is also drawn on pages with no words of the window's: those are in English. */
export function useLang(): Lang {
  return useContext(Words)?.lang ?? 'en';
}

export function useWindow(): WindowWords {
  const words = useContext(Words);
  if (!words) throw new Error('a window part is drawn outside WindowLang');
  return words;
}
