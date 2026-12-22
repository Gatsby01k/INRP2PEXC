'use client';

import { type ReactNode, useState } from 'react';
import type { Says } from '../../../content/window/exchange.ts';
import { ROBOT_NAME } from '../_robot/RobotSays.tsx';
import { openRobot, warmRobot } from '../_robot/open.ts';
import { Lights } from './Lights.tsx';
import { useWindow } from './words.tsx';
import b from './board.module.css';

/** Beside the slip, and under it on a phone: what Bhai says about this moment, and the box to ask him. */
export function BhaiSlip({ says, children }: { says: Says; children?: ReactNode }) {
  const { lang } = useWindow();
  return (
    <section className={b.slip} data-tilt="right" aria-label={ROBOT_NAME}>
      <h2 className={b.slipTitle}>{lang === 'hi' ? 'भाई' : ROBOT_NAME}</h2>
      <Lights key={says.led} led={says.led} lang={lang}>
        {says.line}
      </Lights>
      {children}
      <AskBox />
    </section>
  );
}

/** A box with his name in it: what is typed opens his conversation already answering it; sent empty, it just opens. */
export function AskBox() {
  const { frame } = useWindow();
  const [text, setText] = useState('');
  return (
    <form
      className={b.ask}
      onSubmit={(e) => {
        e.preventDefault();
        openRobot(text);
        setText('');
      }}
    >
      <input value={text} onChange={(e) => setText(e.target.value)} onFocus={warmRobot} placeholder={frame.askPlaceholder} aria-label={frame.askBhai} maxLength={1000} autoComplete="off" enterKeyHint="send" />
      <button type="submit" aria-label={frame.send} aria-haspopup="dialog">
        <Go />
      </button>
    </form>
  );
}

export function Go() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5" />
    </svg>
  );
}
