'use client';

import { useState } from 'react';
import { Shopfront } from '../../../components/door/Shopfront.tsx';
import { BhaiWord, Ticks } from '../../../components/door/Side.tsx';
import a from '../../../components/door/ask.module.css';
import { Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { LinkWords } from '../../../content/window/links.ts';
import { stopRobotByLinkAction } from '../../../server/actions/robot-quiet.ts';
import { Board } from '../../(client)/_window/Board.tsx';
import { Key } from '../../(client)/_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';

/** The question, and what came of it: he looks down while it is asked and sleeps once it is done. */
export function QuietForm({ link, words: x }: { link: string; words: LinkWords['quiet'] }) {
  const { lang, inKit } = useWindow();
  const [state, setState] = useState<'ASK' | 'BUSY' | 'DONE' | 'INVALID'>('ASK');
  async function stop() {
    setState('BUSY');
    const out = await stopRobotByLinkAction({ link }).catch(() => ({ stopped: false }));
    setState(out.stopped ? 'DONE' : 'INVALID');
  }
  const told = state === 'DONE' ? x.done : state === 'INVALID' ? x.gone : null;
  return (
    <Board
      picture={<Shopfront face="down" words={state === 'DONE' ? 'Z Z Z' : null} inKit={inKit} />}
      left={<Ticks title={x.stays.title} lines={x.stays.lines} />}
      right={<BhaiWord led={x.says[0]} line={x.says[1]} lang={lang} />}
    >
      <Slip key={told ? 'told' : 'ask'} {...(told ? { 'data-feed': '' } : {})} aria-labelledby="slip-title">
        <h1 id="slip-title" className={w.title}>
          {told ? told[0] : x.title}
        </h1>
        <p className={a.say} {...(told ? { role: state === 'DONE' ? 'status' : 'alert' } : {})}>
          {told ? told[1] : x.body}
        </p>
        <div className={a.go}>
          {told ? (
            <a className={w.key} href="/">
              {x.open}
            </a>
          ) : (
            <Key onClick={() => void stop()} busy={state === 'BUSY'} busyLabel={x.key}>
              {x.key}
            </Key>
          )}
        </div>
      </Slip>
    </Board>
  );
}
