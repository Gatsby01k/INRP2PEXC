import type { ReactNode } from 'react';
import { FRAME_WORDS } from '../../content/window/frame.ts';
import { HTML_LANG, type Lang } from '../../i18n/lang.ts';
import { Face } from '../window/Face.tsx';
import { LangKey, LangSwitch } from '../window/LangSwitch.tsx';
import { MarkSign } from '../window/Stamp.tsx';
import { ROOM } from '../window/over.ts';
import d from './door.module.css';

/**
 * The street before Bhai's window, for whoever has no session here: the entrance, a price or a deal sent by link, a
 * bhai's invitation. The same wall and the same bar as inside, so signing in changes nothing but the shutter — with the
 * shop's name, the language and at most one way elsewhere in it, and no sections.
 */
export function Door({ lang, home, side, children }: { lang: Lang; home?: string | undefined; side?: ReactNode; children: ReactNode }) {
  const label = FRAME_WORDS[lang].language;
  const brand = (
    <>
      <MarkSign />
      INRP2P
    </>
  );
  return (
    <div className={`${ROOM} ${d.door}`} lang={HTML_LANG[lang]}>
      <Face />
      <header className={d.bar}>
        {home ? (
          <a className={d.brand} href={home}>
            {brand}
          </a>
        ) : (
          <span className={d.brand}>{brand}</span>
        )}
        <LangKey lang={lang} label={label} className={d.key} />
        <LangSwitch lang={lang} label={label} className={d.langs} />
        {side}
      </header>
      {children}
    </div>
  );
}

/** One way elsewhere, in the bar. `tail` is said to a reader and printed where there is room. */
export function DoorLink({ href, children, tail }: { href: string; children: ReactNode; tail?: string | undefined }) {
  return (
    <a className={d.side} href={href}>
      {children}
      {tail ? <span className={d.tail}> {tail}</span> : null}
    </a>
  );
}
