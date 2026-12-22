import type { ReactNode } from 'react';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import type { Lang } from '../../../i18n/lang.ts';
import b from './board.module.css';

const ROWS = 9;

/** Words lit on black glass: in dots where the letters have them, in the same light where they do not (Hindi). */
export function Lit({ text, lang, className }: { text: string; lang: Lang; className?: string | undefined }) {
  if (lang === 'hi' && /[\u0900-\u097f]/.test(text)) return <span className={`${b.litWords} ${className ?? ''}`}>{text}</span>;
  const cols = dotsWide(text);
  return (
    <span className={`${b.lit} ${className ?? ''}`} style={{ aspectRatio: `${cols} / ${ROWS}`, ['--cols' as string]: cols }}>
      <Dots text={text} cols={cols} rows={ROWS} small />
      <span className="ix-visually-hidden">{text}</span>
    </span>
  );
}

/**
 * Bhai speaking in his own light: what matters in dots, and under it the same in plain words. It is how he speaks beside
 * a slip and in a deal's chat, so his lines are never taken for the other person's.
 */
export function Lights({ led, children, lang, live = false }: { led: string; children?: ReactNode; lang: Lang; live?: boolean }) {
  return (
    <div className={b.lights} {...(live ? { role: 'status' } : {})}>
      <Lit text={led} lang={lang} />
      {children ? <p>{children}</p> : null}
    </div>
  );
}
