'use client';

import w from '../../../components/window/window.module.css';
import { TALK_WORDS } from '../../../content/window/talk.ts';
import type { Lang } from '../../../i18n/lang.ts';
import type { RobotFocus } from '../_robot/open.ts';
import { Door, Talk } from './Talk.tsx';
import { useTalk } from './talk.ts';
import t from './talk.module.css';

/**
 * The same conversation opened over a page, in a sheet: about the deal on that page when it is one, answering at once
 * what was typed to him there. His visor's word is lit over his line, since the window with him in it is on the page
 * behind, and the door to a person comes last.
 */
export function TalkSheet({ focus, asked = null, onNavigate, focusAsk = false, lang = 'en' }: { focus: RobotFocus | null; asked?: string | null; onNavigate: () => void; focusAsk?: boolean; lang?: Lang }) {
  const words = TALK_WORDS[lang];
  const talk = useTalk({ focus, asked, inSheet: true, focusAsk, words });
  return (
    <>
      <Talk talk={talk} lang={lang} words={words} lit onNavigate={onNavigate} />
      {talk.beat && !talk.updated ? (
        <section className={`${w.part} ${t.door}`}>
          <h3 className={t.small}>{words.door.title}</h3>
          <Door talk={talk} words={words} />
        </section>
      ) : null}
    </>
  );
}
