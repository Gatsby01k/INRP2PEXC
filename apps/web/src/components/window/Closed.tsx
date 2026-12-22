import type { ReactNode } from 'react';
import type { StaticImageData } from 'next/image';
import { HTML_LANG, type Lang } from '../../i18n/lang.ts';
import { Mark } from './Stamp.tsx';
import s from './closed.module.css';

/**
 * A window with its shutter down: what an address nothing answers gets, and a page that failed. The shutter and the
 * lights over it are one picture (`img/shut-*.webp`), a phone's and a computer's; on the paper left on the counter is
 * what happened and the one key back, and `beside` stands on the wall. It is part of every page of every host, so it
 * brings its own few rules and none of the kit's.
 */
export function Closed({ lang = 'en', brand, picture, title, body, children, beside }: { lang?: Lang; brand: string; picture: { readonly phone: StaticImageData; readonly wide: StaticImageData; readonly alt: string }; title: string; body: string; children: ReactNode; beside?: ReactNode }) {
  return (
    <div className={s.wall} lang={HTML_LANG[lang]}>
      <header>
        <a href="/" className={s.brand} aria-label={brand}>
          <svg viewBox="80 74 352 352" aria-hidden="true" focusable="false">
            <Mark heavy />
          </svg>
          INRP2P
        </a>
      </header>
      <main className={s.main}>
        <picture className={s.window}>
          <source media="(min-width: 640px)" srcSet={picture.wide.src} width={900} height={377} />
          <img src={picture.phone.src} width={390} height={245} alt={picture.alt} />
        </picture>
        <section className={s.slip}>
          <h1>{title}</h1>
          <p>{body}</p>
          {children}
        </section>
        {beside}
      </main>
    </div>
  );
}

export { s as closed };
