'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Act, Move } from '@inrp2p/robot';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { Serial, Tick } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { TalkWords } from '../../../content/window/talk.ts';
import { type Lang, say } from '../../../i18n/lang.ts';
import { strip } from '../../(public)/_landing/led/font.ts';
import { Go } from '../_window/BhaiSlip.tsx';
import { Key } from '../_window/Key.tsx';
import { Lit } from '../_window/Lights.tsx';
import b from '../_window/board.module.css';
import { doorWords } from './door.ts';
import { type Talk as TalkState, left, useEasedHeight } from './talk.ts';
import t from './talk.module.css';

/** How many dots wide the glass of his visor is, in the window and on the slip. */
const VISOR = 26;
/** The word of the moment on his visor, when the glass has room for it: three dots while he thinks. */
export function visorWord(talk: TalkState): string | null {
  if (talk.updated) return null;
  if (talk.busy || !talk.beat) return '· · ·';
  const { visor } = talk.beat;
  return Math.max(...strip(visor).map((row) => row.lastIndexOf('#') + 1)) <= VISOR ? visor : null;
}

interface TalkProps {
  readonly talk: TalkState;
  readonly lang: Lang;
  readonly words: TalkWords;
}

/**
 * One exchange with Bhai: what it is about, the person's line in ink, his answer in his own light with the figures of
 * record and the moves he offers, then the lines they can say back and the box for their own words. `lit` puts the word
 * of his visor over his line, where there is no window with him in it.
 */
export function Talk({ talk, lang, words: x, lit = false, onNavigate }: TalkProps & { lit?: boolean; onNavigate?: (() => void) | undefined }) {
  const { beat, you, done, busy, error, updated, now } = talk;
  const top = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLUListElement>(null);
  const canSay = useId();
  // His glass eases to each answer's height, and so does the list under it, one line shorter once a line has been said.
  useEasedHeight(body, updated ? 'updated' : `${beat?.id ?? ''}:${beat?.lines[0] ?? ''}:${done ?? ''}`);
  useEasedHeight(lines, (beat?.replies ?? []).map((r) => r.id).join(' '));
  // What was said from under his line, on a phone, is answered over the screen's edge: the answer comes into view.
  useEffect(() => {
    if (!you) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    top.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'instant' : 'smooth' });
  }, [you]);
  // His own lines are English whatever the page is in.
  const his = lang === 'en' ? undefined : 'en';
  const thinking = busy !== null;
  const word = visorWord(talk);

  if (updated) {
    return (
      <section className={t.talk} data-lit={lit || undefined} aria-live="polite" aria-label={x.says}>
        <Glass>
          <p className={t.lead}>{x.updated.title}</p>
          <p className={t.more}>{x.updated.body}</p>
        </Glass>
        <div className={t.moves}>
          <Key onClick={() => talk.reload()}>{x.updated.key}</Key>
        </div>
      </section>
    );
  }

  if (!beat) {
    return (
      <section className={t.talk} data-lit={lit || undefined} aria-label={x.says} aria-busy={error ? undefined : true}>
        {you && !error ? <Said you={x.you}>{you}</Said> : null}
        <Glass thinking={error ? undefined : x.thinking}>
          <p className={t.lead}>{error ?? (you ? x.look : x.moment)}</p>
        </Glass>
        {error ? (
          <div className={t.moves}>
            <Key tone="black" onClick={() => void talk.open()}>
              {x.failed.retry}
            </Key>
          </div>
        ) : null}
      </section>
    );
  }

  const [lead, ...rest] = beat.lines;
  const [about, ref] = beat.about?.split(' · ') ?? [];
  return (
    <>
      <section ref={top} className={t.talk} data-lit={lit || undefined} aria-live="polite" aria-atomic="true" aria-label={x.says}>
        {about || you || done ? (
          <div className={t.top}>
            {about ? (
              <p className={t.about}>
                <span>{aboutWords(about, x)}</span>
                {ref ? <Serial of={ref} /> : null}
              </p>
            ) : null}
            {you || done ? (
              <button type="button" className={`${w.text} ${t.again}`} onClick={() => void talk.open()} disabled={thinking}>
                {x.again}
              </button>
            ) : null}
          </div>
        ) : null}
        {you ? <Said you={x.you}>{you}</Said> : null}

        <Glass thinking={thinking ? x.thinking : undefined} said>
          <div ref={body} className={t.body} lang={his}>
            {lit && word && !thinking ? <Lit text={word} lang="en" className={t.word} /> : null}
            {done ? (
              <p className={t.done}>
                <Tick />
                {done}
              </p>
            ) : null}
            <div key={`${beat.id}:${lead}`} className={t.line}>
              {lead ? <p className={t.lead}>{lead}</p> : null}
              {rest.map((line, i) => (
                <p key={i} className={t.more}>
                  {line}
                </p>
              ))}
            </div>
            {beat.facts.length > 0 ? (
              <dl className={t.facts}>
                {beat.facts.map((f) => (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd className={w.num}>
                      {f.value}
                      {f.until && now !== null ? <b>{left(f.until, now)}</b> : null}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </Glass>
        {error ? <Trouble>{error}</Trouble> : null}
        {beat.moves.length > 0 ? (
          <div className={t.moves} lang={his}>
            {beat.moves.map((m, i) => (
              <MoveKey key={`${m.kind}:${m.label}`} move={m} first={i === 0} busy={busy === `move:${i}`} disabled={thinking} onAct={(a) => void talk.act(a, `move:${i}`)} onNavigate={onNavigate} />
            ))}
          </div>
        ) : null}
      </section>

      {beat.answered ? (
        <section className={`${w.part} ${t.answered}`} aria-label={x.answered}>
          <h3 className={t.small}>
            {x.answered}
            <Serial of={beat.answered.ref} />
          </h3>
          {beat.answered.question ? <q>{beat.answered.question}</q> : null}
          <p>{beat.answered.answer}</p>
        </section>
      ) : null}

      <section className={`${w.part} ${t.yours}`}>
        {beat.replies.length > 0 ? (
          <>
            <h3 className={t.small} id={canSay}>
              {x.canSay}
            </h3>
            <ul ref={lines} className={t.replies} aria-labelledby={canSay} lang={his}>
              {beat.replies.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => void talk.say({ reply: r.id }, r.say)} disabled={thinking} aria-busy={busy === r.id || undefined}>
                    {r.say}
                    <Go />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <form className={`${b.ask} ${t.ask}`} onSubmit={talk.submit}>
          <input
            ref={talk.input}
            value={talk.text}
            onChange={(e) => talk.setText(e.target.value)}
            placeholder={beat.replies.length > 0 ? x.ask.own : x.ask.anything}
            aria-label={x.ask.label}
            maxLength={1000}
            autoComplete="off"
            enterKeyHint="send"
          />
          <button type="submit" aria-label={x.ask.send} disabled={thinking || talk.text.trim().length === 0} aria-busy={busy === 'text' || undefined}>
            <Go />
          </button>
        </form>
      </section>
    </>
  );
}

/** The one way to a person at INRP2P, wherever the conversation stands: into the deal's chat, or to the desk's questions. */
export function Door({ talk, words: x, children }: Omit<TalkProps, 'lang'> & { children?: ReactNode }) {
  const door = talk.beat?.person;
  if (!door || talk.updated) return null;
  const [title, detail] = doorWords(door, x);
  return (
    <>
      <p className={t.doorDetail}>
        {door.act ? null : <b>{title}</b>}
        {detail}
      </p>
      {door.act ? (
        <Key tone="paper" size="md" busy={talk.busy === 'door'} busyLabel={title} disabled={talk.busy !== null} onClick={() => void talk.act(door.act!, 'door')}>
          {title}
        </Key>
      ) : null}
      {children}
    </>
  );
}

/** The person's own words, in ink over his answer. */
function Said({ you, children }: { you: string; children: string }) {
  return (
    <p className={t.said}>
      <span>{you}</span>
      <q>{children}</q>
    </p>
  );
}

/** The black glass he speaks on. While he thinks, what he `said` last stays, quieter, and three lights say that he heard. */
function Glass({ thinking, said = false, children }: { thinking?: string | undefined; said?: boolean; children: ReactNode }) {
  return (
    <div className={t.glass} data-quiet={(said && thinking !== undefined) || undefined} aria-busy={thinking ? true : undefined}>
      {children}
      {thinking ? (
        <span className={t.dots} role="img" aria-label={thinking}>
          <i />
          <i />
          <i />
        </span>
      ) : null}
    </div>
  );
}

function MoveKey({ move, first, busy, disabled, onAct, onNavigate }: { move: Move; first: boolean; busy: boolean; disabled: boolean; onAct: (a: Act) => void; onNavigate?: (() => void) | undefined }) {
  const pathname = usePathname();
  const tone = first ? undefined : 'paper';
  if (move.kind === 'DO') {
    return (
      <Key tone={tone} size={first ? undefined : 'md'} busy={busy} busyLabel={move.label} disabled={disabled} onClick={() => onAct(move.act)}>
        {move.label}
      </Key>
    );
  }
  const look = { className: w.key, 'data-tone': tone, 'data-size': first ? undefined : 'md' };
  // A file the server makes (a receipt) opens beside the page; everything else is a move within the workspace.
  if (move.href.startsWith('/api/')) {
    return (
      <a {...look} href={move.href} target="_blank" rel="noreferrer">
        {move.label}
      </a>
    );
  }
  // Already on the deal he points at: the move is the way back to it from this conversation.
  const here = move.href.split('#')[0] === pathname;
  return (
    <Link {...look} href={move.href} onClick={() => onNavigate?.()}>
      {here && move.label === 'Open the deal' ? 'Back to the deal' : move.label}
    </Link>
  );
}

/** "Selling 8,000 USDT", as the server says it, in the page's language. */
function aboutWords(about: string, x: TalkWords): string {
  const [, side, amount] = /^(Selling|Buying) (.+)$/.exec(about) ?? [];
  return side && amount ? say(x.about[side as 'Selling' | 'Buying'], { amount }) : about;
}
