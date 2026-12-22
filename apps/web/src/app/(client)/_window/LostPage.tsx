'use client';

import Link from 'next/link';
import { Slip } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import { WindowLang } from '../../../components/window/words.tsx';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { LOST_WORDS } from '../../../content/window/lost.ts';
import type { Lang } from '../../../i18n/lang.ts';
import { PageHead } from '../_workspace/PageHead.tsx';
import { Board } from './Board.tsx';
import b from './board.module.css';

/** Bhai at his window, as puzzled as the person: what happened, and the one way back. */
export function LostPage({ lang, inKit }: { lang: Lang; inKit: boolean }) {
  const x = LOST_WORDS[lang];
  return (
    <>
      <PageHead title={x.heading} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={inKit}>
        <Board picture={<Window words="? ?" inKit={inKit} />}>
          <Slip>
            <div className={b.lost}>
              {/* The page's name again, for the eye: a reader has it from the heading above. */}
              <p className={w.title} aria-hidden="true">
                {x.heading}
              </p>
              <p>{x.body}</p>
              <Link className={w.key} data-tone="black" href="/">
                {x.key}
              </Link>
            </div>
          </Slip>
        </Board>
      </WindowLang>
    </>
  );
}
