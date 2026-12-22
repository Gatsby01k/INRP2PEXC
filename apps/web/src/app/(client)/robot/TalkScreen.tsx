'use client';

import type { Beat } from '@inrp2p/robot';
import { Ticks } from '../../../components/door/Side.tsx';
import { Slip } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { TalkWords } from '../../../content/window/talk.ts';
import { Board } from '../_window/Board.tsx';
import b from '../_window/board.module.css';
import { useWindow } from '../../../components/window/words.tsx';
import { Door, Talk, visorWord } from './Talk.tsx';
import { useTalk } from './talk.ts';

/** Bhai at his window with nothing else on the counter: his visor says the word of the moment, the slip has the rest. */
export function TalkScreen({ first, words: x }: { first: Beat; words: TalkWords }) {
  const { lang, inKit } = useWindow();
  const talk = useTalk({ focus: null, first, words: x });
  return (
    <Board
      picture={<Window words={visorWord(talk)} face={talk.beat?.tone === 'alert' ? 'down' : 'smile'} inKit={inKit} />}
      left={<Ticks title={x.sure.title} lines={x.sure.lines} />}
      right={
        talk.updated ? null : (
          <section className={b.slip} data-tilt="right">
            <h2 className={b.slipTitle}>{x.door.title}</h2>
            <Door talk={talk} words={x} />
          </section>
        )
      }
    >
      <Slip>
        <p className={w.title} aria-hidden="true">
          {x.title}
        </p>
        <Talk talk={talk} lang={lang} words={x} />
      </Slip>
    </Board>
  );
}
