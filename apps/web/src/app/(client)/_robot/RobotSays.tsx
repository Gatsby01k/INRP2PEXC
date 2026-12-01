'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import type { RobotFace as Face } from '@inrp2p/robot';
import { ArrowIcon, SendIcon } from '../_workspace/icons.tsx';
import { openRobot, warmRobot } from './open.ts';
import { RobotFace } from './RobotFace.tsx';
import type { Speech, SpeechTone } from './speech.ts';
import styles from './says.module.css';

/** The robot's name (owner's choice, 2026-11-28): Hinglish for "bro" — the one who has your back in a deal. */
export const ROBOT_NAME = 'Bhai';

const FACE: Record<SpeechTone, Face> = { calm: 'calm', guard: 'look', alert: 'alert', happy: 'happy' };

/**
 * Bhai speaking, as a character in a game speaks: a white line of dialogue with his name on a black glass tab over its
 * corner, its tail towards him, the words arriving one after another as if said. The first sentence is what matters;
 * a second, quieter one says why. Never a popup, never in the way of the move, one line at a time — the bubble arrives
 * again only when what it says changes (`speech.key`).
 *
 * `variant` is where it stands: `field` on the mark's orange stage, beside the big robot; `sheet` on a white card, where
 * his small face speaks instead.
 *
 * `ask` puts the box to answer him right under his words (`AskBhai`) — on a stage it is there unless turned off: what he
 * says is the first line of a conversation, and the person's own line is typed where they read his.
 */
export function RobotSays({
  speech,
  variant = 'field',
  ask = variant === 'field',
  live = true,
  className,
}: {
  speech: Speech;
  variant?: 'field' | 'sheet';
  ask?: boolean;
  /** Announced politely when it changes; off where the stage around it already announces. */
  live?: boolean;
  className?: string | undefined;
}) {
  const [lead, ...rest] = speech.lines;
  let n = 0;
  // Each word its own span, a plain space between them, so lines still break where words do.
  const words = (text: string) =>
    text.split(/\s+/).filter(Boolean).map((w) => (
      <Fragment key={n}>
        <span className={styles.w} style={{ ['--w' as string]: n++ }}>
          {w}
        </span>{' '}
      </Fragment>
    ));
  return (
    <div
      key={speech.key}
      className={`${styles.says}${className ? ` ${className}` : ''}`}
      data-variant={variant}
      data-tone={speech.tone}
      {...(live ? { role: 'status', 'aria-live': 'polite' } : {})}
    >
      {variant === 'sheet' ? <RobotFace face={FACE[speech.tone]} size={38} className={styles.avatar} /> : null}
      <div className={styles.bubble} {...(ask ? { 'data-ask': '' } : {})}>
        <span className={styles.tab}>
          <i className={styles.led} aria-hidden="true" />
          <span className={styles.name}>{ROBOT_NAME}</span>
        </span>
        <p className={styles.text}>
          {lead ? <span className={styles.lead}>{words(lead)}</span> : null}
          {rest.map((line, i) => (
            <span key={i} className={styles.more}>
              {words(line)}
            </span>
          ))}
        </p>
        {speech.action ? (
          <Link className={styles.action} href={speech.action.href}>
            {speech.action.label}
            <ArrowIcon />
          </Link>
        ) : null}
        {ask ? <AskBhai className={styles.askIn} /> : null}
      </div>
    </div>
  );
}

/**
 * The way in to Bhai, as the thing everyone already knows how to use: a box to type in, with his name in it. What is
 * typed here opens his conversation already answering it; sent empty, it opens the conversation with the lines a person
 * in this spot usually says. In his bubble it sits under his words; on a stage too short for his bubble it stands alone.
 */
export function AskBhai({ className }: { className?: string | undefined }) {
  const [text, setText] = useState('');
  return (
    <form
      className={`${styles.askRow}${className ? ` ${className}` : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        openRobot(text);
        setText('');
      }}
    >
      <input
        className={styles.askInput}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={warmRobot}
        onPointerEnter={warmRobot}
        placeholder={`Ask ${ROBOT_NAME} anything…`}
        aria-label={`Your question to ${ROBOT_NAME}`}
        maxLength={1000}
        autoComplete="off"
        enterKeyHint="send"
      />
      <button type="submit" className={styles.askSend} aria-label={`Ask ${ROBOT_NAME}`} aria-haspopup="dialog" onPointerEnter={warmRobot}>
        <SendIcon />
      </button>
    </form>
  );
}
