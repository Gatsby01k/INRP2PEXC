import type { ReactNode } from 'react';
import type { Lang } from '../../i18n/lang.ts';
import { Lights } from '../../app/(client)/_window/Lights.tsx';
import b from '../../app/(client)/_window/board.module.css';
import { Tick } from '../window/Slip.tsx';
import w from '../window/window.module.css';
import s from './side.module.css';

/**
 * The slips that hang beside the one at a door, and under it on a phone: what holds here, what comes next, whose window
 * it is, and what Bhai says about it. None of them is needed to answer the slip between them.
 */

/** More than one slip on the same side, one under the other. */
export function Pile({ children }: { children: ReactNode }) {
  return <div className={s.pile}>{children}</div>;
}

/** What holds here, each line with the clerk's ink tick. */
export function Ticks({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <section className={b.slip} data-tilt="left">
      <h2 className={b.slipTitle}>{title}</h2>
      <ul className={s.ticks}>
        {lines.map((line) => (
          <li key={line}>
            <Tick />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What comes next, in order: its number, and what it means in a few words. */
export function Steps({ title, lines }: { title: string; lines: readonly (readonly [string, string])[] }) {
  return (
    <section className={b.slip} data-tilt="left">
      <h2 className={b.slipTitle}>{title}</h2>
      <ol className={s.steps}>
        {lines.map(([line, note]) => (
          <li key={line}>
            <b>{line}</b>
            <span>{note}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Another window, and the key that leads to it. */
export function Elsewhere({ title, over, body, href, label, tone = 'black' }: { title: string; over?: string | undefined; body: string; href: string; label: string; tone?: 'black' | 'paper' }) {
  return (
    <section className={b.slip} data-tilt="right">
      {over ? <p className={s.over}>{over}</p> : null}
      <h2 className={b.slipTitle}>{title}</h2>
      <p className={s.body}>{body}</p>
      <a className={w.key} data-tone={tone} data-size="md" href={href}>
        {label}
      </a>
    </section>
  );
}

/** What Bhai says about this moment, in his own light. There is no box to ask him in: that is inside, with an account. */
export function BhaiWord({ led, line, lang, children }: { led: string; line: string; lang: Lang; children?: ReactNode }) {
  const name = lang === 'hi' ? 'भाई' : 'Bhai';
  return (
    <section className={b.slip} data-tilt="right">
      <h2 className={b.slipTitle}>{name}</h2>
      <Lights key={led} led={led} lang={lang}>
        {line}
      </Lights>
      {children}
    </section>
  );
}
