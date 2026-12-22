import { type FormEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { unstable_isUnrecognizedActionError } from 'next/navigation';
import type { Act, Beat } from '@inrp2p/robot';
import { newIntentKey } from '../../../components/useCommand.tsx';
import type { TalkWords } from '../../../content/window/talk.ts';
import { bhaiActAction, bhaiOpenAction, bhaiSayAction } from '../../../server/actions/robot.ts';
import { type RobotFocus, reloadForUpdate } from '../_robot/open.ts';

/** Time left on a clock of record, as a person reads a countdown: "11:58", "1:04:10", "0:00". */
export function left(until: string, now: number): string {
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  const h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/**
 * His line changes length with every answer; the box that holds it eases from the height it had to the height it
 * needs, so nothing under it jumps. Measured, not guessed: `height: auto` cannot be animated by a stylesheet alone.
 */
export function useEasedHeight(ref: RefObject<HTMLElement | null>, key: string): void {
  const before = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const to = el.offsetHeight;
    const from = before.current;
    before.current = to;
    if (from === null || Math.abs(from - to) < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.style.height = `${from}px`;
    el.style.overflow = 'hidden';
    // The height it had is drawn first; the transition then runs from it.
    void el.offsetHeight;
    el.style.transition = 'height 280ms cubic-bezier(0.2, 0.7, 0.2, 1)';
    el.style.height = `${to}px`;
    const rest = () => {
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
    };
    const timer = window.setTimeout(rest, 320);
    return () => {
      window.clearTimeout(timer);
      rest();
    };
  }, [ref, key]);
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

interface TalkOptions {
  /** The deal the person is looking at, when they are on one. */
  readonly focus: RobotFocus | null;
  /** What he says first, when the server already read it with the page. */
  readonly first?: Beat | null;
  /** What the person already typed to him on the page: he opens answering it. */
  readonly asked?: string | null;
  /** Opened over a page, which he comes back to after a reload; on his own page the page itself is the conversation. */
  readonly inSheet?: boolean;
  /** Opened to be asked: the box takes the focus once the sheet has settled. */
  readonly focusAsk?: boolean;
  readonly words: TalkWords;
}

export type Talk = ReturnType<typeof useTalk>;

/**
 * A conversation with Bhai (ADR 0041), the way a character in a game is spoken to: he says his line; the person answers
 * with a line of their own — the few things someone in exactly their spot says, in the first person — or in their own
 * words. One exchange is on screen at a time, never a transcript.
 *
 * Every line of his comes from the server, read fresh from the record; a move he offers is the person's own command,
 * run by the server as their own button would run it.
 */
export function useTalk({ focus, first = null, asked = null, inSheet = false, focusAsk = false, words }: TalkOptions) {
  const [beat, setBeat] = useState<Beat | null>(first);
  // Opened already asked: their line is up and he is thinking from the first frame — no hello in between.
  const [you, setYou] = useState<string | null>(first ? null : asked);
  const [done, setDone] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(!first && asked ? 'text' : null);
  const [error, setError] = useState<string | null>(null);
  // INRP2P was released while this page was open: nothing he is asked can be answered until the page is reloaded.
  const [updated, setUpdated] = useState(false);
  // The server's clock against this device's, so a countdown counts what the record counts.
  const skew = useRef(0);
  // Null until this device has met the server's clock: a countdown is never drawn from a guess (nor by the server).
  const [now, setNow] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusKey = focus ? `${focus.kind}:${focus.ref}` : '';
  // The deal he chose to speak of when he opened: every next line names it, so the server reads that one deal alone.
  const subject = useRef<{ focus: RobotFocus | null; pinned: boolean }>({ focus, pinned: false });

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
      subject.current = { focus: out.result.subject, pinned: true };
      show(out.result.beat);
      setYou(null);
      setDone(null);
    } else setError(out && !out.ok ? out.message : words.failed.open);
    // `focus` is an object made anew on every render; its key says whether it changed.
  }, [focusKey, show, inSheet, words]);

  // The question that opened him is answered once; the hello he would have said is not fetched before it.
  const answered = useRef(false);
  useEffect(() => {
    if (first) return show(first);
    if (!asked) return void open();
    if (answered.current) return;
    answered.current = true;
    void (async () => {
      const { out, stale } = await reach(() => bhaiSayAction({ focus, pinned: false, text: asked }));
      setBusy(null);
      if (stale) return setUpdated(true);
      if (out?.ok) {
        subject.current = { focus: out.result.subject, pinned: true };
        setYou(out.result.said || asked);
        return show(out.result.beat);
      }
      // Not answered: he opens as he always does, and their words wait in the box to be sent again.
      await open();
      setText(asked);
      setError(out && !out.ok ? out.message : words.failed.answer);
    })();
    // `focus` is read once, as it was when he was opened.
  }, [first, asked, open, show, words]);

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

  async function say(said: { reply?: string; text?: string }, shown: string) {
    if (busy) return;
    // Shown the moment it is said: their line is up, the box is empty, he is thinking. A wait with nothing on screen
    // reads as a page that froze.
    const before = { you, text };
    setBusy(said.reply ?? 'text');
    setError(null);
    setDone(null);
    setYou(shown);
    setText('');
    const { out, stale } = await reach(() => bhaiSayAction({ ...subject.current, reply: said.reply ?? null, text: said.text ?? null }));
    setBusy(null);
    if (stale) return setUpdated(true);
    if (!out?.ok) {
      // Nothing was answered: what they had typed is theirs again, to send once more or change.
      setYou(before.you);
      setText(said.text ?? before.text);
      setError(out && !out.ok ? out.message : words.failed.answer);
      return;
    }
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
    const { out, stale } = await reach(() => bhaiActAction({ ...subject.current, act: a, said: typed || you || null }, newIntentKey()));
    setBusy(null);
    if (stale) return setUpdated(true);
    if (!out?.ok) return setError(out && !out.ok ? out.message : words.failed.act);
    setText('');
    setYou(null);
    setDone(out.result.done);
    show(out.result.beat);
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (t) void say({ text: t }, t);
  };

  const reload = () => void reloadForUpdate({ auto: false, reopen: inSheet });

  return { beat, you, done, text, setText, busy, error, updated, now, input, open, say, act, submit, reload };
}
