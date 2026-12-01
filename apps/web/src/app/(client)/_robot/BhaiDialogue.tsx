'use client';

import { type FormEvent, Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { unstable_isUnrecognizedActionError, usePathname } from 'next/navigation';
import type { Act, Beat, Move } from '@inrp2p/robot';
import { newIntentKey } from '../../../components/useCommand.tsx';
import { bhaiActAction, bhaiOpenAction, bhaiSayAction } from '../../../server/actions/robot.ts';
import { strip } from '../../(public)/_landing/led/font.ts';
import { Led } from '../../(public)/_landing/led/Led.tsx';
import type { RobotMood } from '../../(public)/_landing/robot/cues.ts';
import { RobotFigure } from '../_assistant/RobotFigure.tsx';
import { ArrowIcon, CheckIcon, ChevronIcon, SendIcon, ShieldIcon, SupportIcon } from '../_workspace/icons.tsx';
import shell from '../shell.module.css';
import { type RobotFocus, reloadForUpdate } from './open.ts';
import says from './says.module.css';
import styles from './dialogue.module.css';

/** What his visor's word means for his face: searching and checking look like waiting, whatever the tone. */
const BUSY: ReadonlySet<string> = new Set(['SCAN', 'ON IT', '₹ ?', 'WAIT', 'HOLD']);

/** His visor is 26 LEDs wide: a word that fits stands still on it; a longer one runs across. */
const VISOR_COLS = 26;
const VISOR_PITCH = 3;

const moodOf = (beat: Beat): RobotMood =>
  beat.tone === 'alert' ? 'alert' : beat.tone === 'guard' ? 'focused' : beat.tone === 'happy' ? 'success' : BUSY.has(beat.visor) ? 'waiting' : 'ready';

/** Time left on a clock of record, as a person reads a countdown: "11:58", "1:04:10", "now". */
function left(until: string, now: number): string {
  const s = Math.floor((Date.parse(until) - now) / 1000);
  if (s <= 0) return 'now';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/**
 * One call to the server, and whether it failed because this page is older than the server: INRP2P was released while
 * the page was open, and the call it knows no longer exists there. Trying again can never help; a reload always does.
 */
async function reach<T>(call: () => Promise<T>): Promise<{ readonly out: T | null; readonly stale: boolean }> {
  try {
    return { out: await call(), stale: false };
  } catch (e) {
    return { out: null, stale: unstable_isUnrecognizedActionError(e) };
  }
}

/**
 * A conversation with Bhai (ADR 0041), the way a character in a game is spoken to: he says his line on the mark's
 * orange, beside himself; the person answers with a line of their own — the few things someone in exactly their spot
 * says, in the first person — or in their own words. One exchange is on screen at a time, never a transcript.
 *
 * Every line of his comes from the server, read fresh from the record; a move he offers is the person's own command,
 * run by the server as their own button would run it. At the foot, always, the one door to a person at INRP2P.
 */
export function BhaiDialogue({
  focus,
  first = null,
  onNavigate,
  focusAsk = false,
}: {
  /** The deal the person is looking at, when they are on one. */
  focus: RobotFocus | null;
  /** What he says first, when the server already read it with the page. */
  first?: Beat | null;
  onNavigate?: (() => void) | undefined;
  /** Opened to be asked: the box takes the focus once the sheet has settled. */
  focusAsk?: boolean;
}) {
  const [beat, setBeat] = useState<Beat | null>(first);
  const [you, setYou] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // INRP2P was released while this page was open: nothing he is asked can be answered until the page is reloaded.
  const [updated, setUpdated] = useState(false);
  // In the masthead's sheet he comes back open after the reload; on his own page the page itself is the conversation.
  const inSheet = onNavigate !== undefined;
  // The server's clock against this device's, so a countdown counts what the record counts.
  const skew = useRef(0);
  // Null until this device has met the server's clock: a countdown is never drawn from a guess (nor by the server).
  const [now, setNow] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusKey = focus ? `${focus.kind}:${focus.ref}` : '';

  const show = useCallback((b: Beat) => {
    skew.current = Date.parse(b.now) - Date.now();
    setNow(Date.now() + skew.current);
    setBeat(b);
  }, []);

  const open = useCallback(async () => {
    setError(null);
    const { out, stale } = await reach(() => bhaiOpenAction({ focus }));
    if (stale) {
      // Nothing has been said yet, so nothing is lost: he reloads the page himself and opens again on the new one.
      if (!reloadForUpdate({ auto: true, reopen: inSheet })) setUpdated(true);
      return;
    }
    if (out?.ok) {
      show(out.result.beat);
      setYou(null);
      setDone(null);
    } else setError(out && !out.ok ? out.message : 'I could not look just now. Try again in a moment.');
    // `focus` is an object made anew on every render; its key says whether it changed.
  }, [focusKey, show, inSheet]);

  useEffect(() => {
    if (first) show(first);
    else void open();
  }, [first, open, show]);

  // Opened to be asked, with a keyboard at hand: the box is ready once he has spoken. On a phone it is not focused —
  // the keyboard would cover the very lines the person came to tap.
  const spoken = beat !== null;
  useEffect(() => {
    if (!focusAsk || !spoken || !window.matchMedia('(pointer: fine)').matches) return;
    // After the sheet's own focus move to its first control, so the box keeps it.
    const timer = window.setTimeout(() => input.current?.focus(), 160);
    return () => window.clearTimeout(timer);
  }, [focusAsk, spoken]);

  // A clock of record on screen ticks; with none, nothing runs.
  const timed = beat?.facts.some((f) => f.until) ?? false;
  useEffect(() => {
    if (!timed) return;
    const tick = window.setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => window.clearInterval(tick);
  }, [timed]);

  async function say(input: { reply?: string; text?: string }, shown: string) {
    if (busy) return;
    setBusy(input.reply ?? 'text');
    setError(null);
    const { out, stale } = await reach(() => bhaiSayAction({ focus, reply: input.reply ?? null, text: input.text ?? null }));
    setBusy(null);
    if (stale) {
      setUpdated(true);
      return;
    }
    if (!out?.ok) {
      setError(out && !out.ok ? out.message : 'I could not answer just now. Try again in a moment.');
      return;
    }
    setText('');
    setDone(null);
    setYou(out.result.said || shown);
    show(out.result.beat);
  }

  async function act(a: Act, key: string) {
    if (busy) return;
    setBusy(key);
    setError(null);
    // What the person just said to him, or is typing, goes with a call for a person — to the desk, in their own words:
    // nobody should have to say it twice.
    const typed = text.trim();
    const { out, stale } = await reach(() => bhaiActAction({ focus, act: a, said: typed || you || null }, newIntentKey()));
    setBusy(null);
    if (stale) {
      setUpdated(true);
      return;
    }
    if (!out?.ok) {
      setError(out && !out.ok ? out.message : 'That did not go through. Try again in a moment.');
      return;
    }
    setText('');
    setYou(null);
    setDone(out.result.done);
    show(out.result.beat);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (t) void say({ text: t }, t);
  }

  if (updated) {
    return (
      <div className={styles.dialogue}>
        <section className={`${shell.brandField} ${styles.scene}`} aria-live="polite" aria-label="Bhai says">
          <div className={styles.portrait} aria-hidden="true">
            <RobotFigure mood="ready" live={false} className={styles.figure} />
          </div>
          <div className={styles.top} />
          <div className={`${says.says} ${styles.says}`} data-tone="calm">
            <div className={`${says.bubble} ${styles.bubble}`}>
              <span className={says.tab}>
                <i className={says.led} aria-hidden="true" />
                <span className={says.name}>Bhai</span>
              </span>
              <p className={styles.text}>
                <span className={styles.lead}>INRP2P was just updated.</span>
                <span className={styles.more}>This page is the older one. Reload it and I’m right back — nothing of yours was changed.</span>
              </p>
              <div className={styles.moves}>
                <button type="button" className={styles.move} onClick={() => reloadForUpdate({ auto: false, reopen: inSheet })}>
                  Reload
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (!beat) {
    return (
      <div className={styles.dialogue}>
        <section className={`${shell.brandField} ${styles.scene}`} aria-busy={error ? undefined : 'true'}>
          <div className={styles.portrait} aria-hidden="true">
            <RobotFigure mood={error ? 'alert' : 'waiting'} live={false} className={styles.figure} />
          </div>
          <div className={styles.top} />
          <div className={`${says.says} ${styles.says}`} data-tone="calm">
            <div className={`${says.bubble} ${styles.bubble}`}>
              <span className={says.tab}>
                <i className={says.led} aria-hidden="true" />
                <span className={says.name}>Bhai</span>
              </span>
              <p className={styles.text}>
                <span className={styles.lead}>{error ?? 'One moment — looking at where you are.'}</span>
              </p>
              {error ? (
                <div className={styles.moves}>
                  <button type="button" className={styles.move} onClick={() => void open()}>
                    Try again
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      </div>
    );
  }

  let n = 0;
  // Each word its own span, a plain space between them, so lines still break where words do.
  const words = (line: string) =>
    line.split(/\s+/).filter(Boolean).map((w) => (
      <Fragment key={n}>
        <span className={says.w} style={{ ['--w' as string]: n++ }}>
          {w}
        </span>{' '}
      </Fragment>
    ));
  const [lead, ...rest] = beat.lines;
  const door = beat.person;

  return (
    <div className={styles.dialogue} data-tone={beat.tone}>
      <section className={`${shell.brandField} ${styles.scene}`} aria-live="polite" aria-atomic="true" aria-label="Bhai says">
        <div className={styles.portrait} aria-hidden="true">
          <RobotFigure mood={moodOf(beat)} live={false} className={styles.figure} />
          <span className={styles.visor} key={beat.visor}>
            <Led text={beat.visor} mode={strip(beat.visor)[0]!.length > VISOR_COLS ? 'marquee' : 'static'} pitch={VISOR_PITCH} rows={9} speed={13} className={styles.visorLed} />
          </span>
        </div>

        <div className={styles.top}>
          {beat.about ? (
            <p className={styles.about}>
              {beat.about.split(' · ').map((part) => (
                <span key={part}>{part}</span>
              ))}
            </p>
          ) : null}
          {you ? (
            <p className={styles.you}>
              <span className={styles.youTag}>You</span>
              <q>{you}</q>
            </p>
          ) : null}
          {you || done ? (
            <button type="button" className={styles.again} onClick={() => void open()} disabled={busy !== null}>
              <span aria-hidden="true">↺</span> Start over
            </button>
          ) : null}
        </div>

        <div key={`${beat.id}:${lead}`} className={`${says.says} ${styles.says}`} data-tone={beat.tone}>
          <div className={`${says.bubble} ${styles.bubble}`}>
            <span className={says.tab}>
              <i className={says.led} aria-hidden="true" />
              <span className={says.name}>Bhai</span>
            </span>
            {done ? (
              <p className={styles.done}>
                <CheckIcon className={styles.doneIcon} />
                {done}
              </p>
            ) : null}
            <p className={styles.text}>
              {lead ? <span className={styles.lead}>{words(lead)}</span> : null}
              {rest.map((line, i) => (
                <span key={i} className={styles.more}>
                  {words(line)}
                </span>
              ))}
            </p>
            {beat.facts.length > 0 ? (
              <ul className={styles.facts}>
                {beat.facts.map((f) => (
                  <li key={f.label} className={`${shell.visor} ${styles.fact}`}>
                    <span className={styles.factLabel}>{f.label}</span>
                    <span className={`${shell.led} ${styles.factValue} ix-num`}>{f.value}</span>
                    {f.until && now !== null ? <span className={`${styles.factLeft} ix-num`}>{left(f.until, now)}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {beat.moves.length > 0 ? (
              <div className={styles.moves}>
                {beat.moves.map((m, i) => (
                  <MoveButton key={`${m.kind}:${m.label}`} move={m} primary={i === 0} busy={busy === `move:${i}`} disabled={busy !== null} onAct={(a) => void act(a, `move:${i}`)} onNavigate={onNavigate} />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {beat.answered ? (
        <section className={styles.answered} aria-label="A person at INRP2P answered">
          <h3 className={styles.answeredHead}>
            <ShieldIcon />
            A person at INRP2P answered · {beat.answered.ref}
          </h3>
          {beat.answered.question ? <q className={styles.answeredAsked}>{beat.answered.question}</q> : null}
          <p className={styles.answeredWords}>{beat.answered.answer}</p>
        </section>
      ) : null}

      {beat.replies.length > 0 ? (
        <ul className={styles.replies} aria-label="What you can say">
          {beat.replies.map((r) => (
            <li key={r.id}>
              <button type="button" className={styles.reply} onClick={() => void say({ reply: r.id }, r.say)} disabled={busy !== null} aria-busy={busy === r.id || undefined}>
                <span className={styles.replyMark} aria-hidden="true" />
                <span className={styles.replyWords}>{r.say}</span>
                <ChevronIcon className={styles.replyGo} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <form className={styles.sayRow} onSubmit={submit}>
        <label className="ix-visually-hidden" htmlFor="robot-ask">
          Ask Bhai
        </label>
        <input
          ref={input}
          id="robot-ask"
          className={styles.sayInput}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={beat.replies.length > 0 ? 'Or say it your way' : 'Ask me anything'}
          maxLength={1000}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className={styles.saySend} disabled={busy !== null || text.trim().length === 0} aria-label="Ask" aria-busy={busy === 'text' || undefined}>
          <SendIcon className={shell.toolIcon} />
        </button>
      </form>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <footer className={styles.door} data-state={door.state.toLowerCase()}>
        <span className={styles.doorTile} aria-hidden="true">
          {door.act ? <SupportIcon /> : <ShieldIcon />}
        </span>
        <span className={styles.doorText}>
          <b>{door.title}</b>
          <span>{door.detail}</span>
        </span>
        {door.act ? (
          <button type="button" className={styles.doorGo} onClick={() => void act(door.act!, 'door')} disabled={busy !== null} aria-busy={busy === 'door' || undefined} aria-label={door.title}>
            <ArrowIcon />
          </button>
        ) : null}
      </footer>
    </div>
  );
}

function MoveButton({ move, primary, busy, disabled, onAct, onNavigate }: { move: Move; primary: boolean; busy: boolean; disabled: boolean; onAct: (a: Act) => void; onNavigate?: (() => void) | undefined }) {
  const pathname = usePathname();
  const className = primary ? styles.move : `${styles.move} ${styles.moveQuiet}`;
  // Already on the deal he points at: the move is the way back to it from this conversation.
  const here = move.kind === 'GO' && move.href.split('#')[0] === pathname;
  const label = here && move.label === 'Open the deal' ? 'Back to the deal' : move.label;
  if (move.kind === 'DO') {
    return (
      <button type="button" className={className} onClick={() => onAct(move.act)} disabled={disabled} aria-busy={busy || undefined}>
        {label}
      </button>
    );
  }
  // A file the server makes (a receipt) opens beside the page; everything else is a move within the workspace.
  if (move.href.startsWith('/api/')) {
    return (
      <a className={className} href={move.href} target="_blank" rel="noreferrer">
        {label}
        <ArrowIcon className={styles.moveIcon} />
      </a>
    );
  }
  return (
    <Link className={className} href={move.href} onClick={() => onNavigate?.()}>
      {label}
      <ArrowIcon className={styles.moveIcon} />
    </Link>
  );
}
