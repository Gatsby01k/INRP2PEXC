'use client';

import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { report } from '../../../components/acquisition-beacon.ts';
import { DESK_NAME_PARAM, DESK_NAME_PATH, type DeskNameAnswer, type NameClaimCopy, deskNameOf, isDeskName } from '../../../components/desk-name.ts';
import { Shutter } from '../../../components/door/Shutter.tsx';
import blueWide from '../../../components/door/img/wide-blue-off.webp';
import blue from '../../../components/door/img/blue-off.webp';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import w from '../../../components/window/window.module.css';
import { canLight } from '../../(public)/_landing/led/font.ts';
import { BhaiSign } from './MarketSlip.tsx';
import street from './img/street.webp';
import s from './hero.module.css';

interface Answer {
  readonly name: string;
  readonly state: DeskNameAnswer | null;
  readonly suggestion: string | null;
}
type State = 'idle' | 'checking' | 'free' | 'taken' | 'invalid' | 'failed';

/** How far the window's shutter is down for each answer: nearly up while there is none, up for a free name, and down with the word painted on it for a taken one. */
const DOWN: Record<State, number> = { idle: 0.2, checking: 0.2, invalid: 0.2, failed: 0.2, free: 0, taken: 0.66 };
/** The sign's dots across, for a short name; a longer one is set in as many as it needs. */
const SIGN = 66;

/** The name as a sign writes it: `sharma-otc` and `Sharma OTC` are both SHARMA OTC. */
const onSign = (typed: string): string => typed.replace(/[-_\s]+/g, ' ').trim().toUpperCase().slice(0, 30);

/**
 * The trader's own window, and the paper out of it that asks for its name (ADR 0052). A visitor types the name their
 * clients know them by: it lights up on the sign over the window as they type, and — before they sign in to anything —
 * they see whether `inrp2p.com/<name>` is free, and which number the next desk to open gets. A free name rolls the
 * shutter up; a taken one brings it down.
 *
 * It holds nothing: the paper says so, and the name becomes theirs when their desk opens. What it does is carry the name
 * forward: every way in on the page (`a[data-cta]` inside `[data-traders-page]`) gains it (`?name=`), and the desk's own
 * form offers it back. The server learns that a name was tried and whether it was free, never the name.
 *
 * On a computer the window stands in a street of them, beside Bhai's; in the hand it is the only one.
 */
export function NameWindow({ copy, host, visor, children }: { copy: NameClaimCopy; host: string; visor: string; children: ReactNode }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const reported = useRef(new Set<string>());
  const name = deskNameOf(typed);
  const current = answer && answer.name === name ? answer : null;
  const free = current?.state === 'FREE';

  // A personal link names the address it was written for (`?name=`): the field opens on it, and checks it.
  useEffect(() => {
    const named = deskNameOf(new URLSearchParams(window.location.search).get(DESK_NAME_PARAM) ?? '');
    if (named) setTyped(named);
  }, []);

  // The number alone, once the page is at rest: it is a line of text, never worth a moment of the first paint.
  useEffect(() => {
    const ask = () =>
      fetch(DESK_NAME_PATH)
        .then((r) => (r.ok ? r.json() : null))
        .then((b: { next?: unknown } | null) => (typeof b?.next === 'number' ? setNext(b.next) : undefined))
        .catch(() => undefined);
    const timer = window.setTimeout(ask, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  // Ask a moment after the typing stops; an answer for a name that is no longer in the field is dropped.
  useEffect(() => {
    setFailed(false);
    if (!isDeskName(name)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`${DESK_NAME_PATH}?${DESK_NAME_PARAM}=${encodeURIComponent(name)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((b: { name?: unknown; state?: unknown; suggestion?: unknown; next?: unknown }) => {
          if (b.name !== name) return;
          const state = b.state === 'FREE' || b.state === 'TAKEN' || b.state === 'RESERVED' || b.state === 'INVALID' ? b.state : null;
          setAnswer({ name, state, suggestion: typeof b.suggestion === 'string' ? b.suggestion : null });
          if (typeof b.next === 'number') setNext(b.next);
          const key = state === 'FREE' ? 'free' : state === 'TAKEN' || state === 'RESERVED' ? 'taken' : null;
          if (key && !reported.current.has(key)) {
            reported.current.add(key);
            report('TRADERS', 'NAME', { placement: `hero_${key}` });
          }
        })
        .catch((e: unknown) => {
          if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true);
        });
    }, 320);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [name]);

  const waysIn = () => [...(root.current?.closest<HTMLElement>('[data-traders-page]')?.querySelectorAll<HTMLAnchorElement>('a[data-cta]') ?? [])];

  // The name rides on every way in on the page: each keeps what it already carries and gains the name while it is free.
  useEffect(() => {
    for (const a of waysIn()) {
      const to = new URL(a.href);
      if (free) to.searchParams.set(DESK_NAME_PARAM, name);
      else to.searchParams.delete(DESK_NAME_PARAM);
      a.href = to.toString();
    }
  }, [free, name]);

  const state: State =
    typed.trim() === ''
      ? 'idle'
      : !isDeskName(name)
        ? 'invalid'
        : failed
          ? 'failed'
          : !current || current.state === null
            ? 'checking'
            : current.state === 'FREE'
              ? 'free'
              : current.state === 'INVALID'
                ? 'invalid'
                : 'taken';

  const address = <b className={s.address}>{`${host}/${name}`}</b>;
  const over = onSign(typed) || onSign(copy.placeholder);
  const says = state === 'free' ? copy.states.FREE.toUpperCase() : state === 'checking' ? '...' : state === 'invalid' ? '?' : visor;

  return (
    <>
      <div className={s.scene} style={{ '--down': DOWN[state] } as CSSProperties} aria-hidden="true">
        <span className={s.sill} />
        <picture>
          <source media="(min-width: 1024px)" srcSet={street.src} width={street.width} height={street.height} />
          <source media="(min-width: 640px)" srcSet={blueWide.src} width={900} height={380} />
          <img className={s.picture} src={blue.src} width={390} height={200} alt="" decoding="async" fetchPriority="high" />
        </picture>
        <span className={s.visor}>
          <Dots text={says} cols={26} rows={16} unlit />
        </span>
        {/* The shutter: painted in the picture's own light in the hand, in the frame's in the street. */}
        <span className={s.near}>
          <Shutter paint={copy.states.TAKEN.toUpperCase()} ink="#1f5fe0" logo={false} />
        </span>
        <span className={s.hole}>
          <span className={s.roll}>
            <b>{copy.states.TAKEN}</b>
          </span>
        </span>
        <span className={s.sign}>{canLight(over) ? <Dots text={over} cols={Math.max(SIGN, dotsWide(over) + 6)} rows={11} small /> : <b>{over}</b>}</span>
        <BhaiSign className={s.bhaiSign} />
      </div>

      <div ref={root} className={s.mine} data-state={state} data-name-claim="">
        {/* The number arrives a moment after the page: its line is there before it, so nothing moves when it does. */}
        <p className={s.next}>
          {next ? (
            <>
              {copy.next.lead}
              {next} {copy.next.tail}
            </>
          ) : null}
        </p>
        <label className={s.label} htmlFor={id}>
          {copy.label}
        </label>
        <div className={s.field}>
          <span className={s.host} aria-hidden="true">
            {host}/
          </span>
          <input
            id={id}
            className={s.input}
            value={typed}
            onChange={(e) => setTyped(e.target.value.slice(0, 40))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && free) waysIn().find((a) => a.dataset.cta === 'hero')?.click();
            }}
            placeholder={copy.placeholder}
            aria-label={copy.field}
            aria-describedby={`${id}-hint ${id}-note`}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={40}
          />
          {state === 'free' || state === 'taken' ? (
            <span className={s.state} data-is={state}>
              {copy.states[state === 'free' ? 'FREE' : 'TAKEN']}
            </span>
          ) : null}
        </div>
        <div className={s.answer}>
          <span id={`${id}-hint`} className={state === 'idle' ? undefined : 'ix-visually-hidden'}>
            {copy.hint}
          </span>
          <p id={`${id}-note`} aria-live="polite">
            {state === 'idle' ? null : state === 'invalid' ? (
              copy.invalid
            ) : state === 'failed' ? (
              copy.failed
            ) : state === 'checking' ? (
              copy.checking
            ) : state === 'free' ? (
              <>
                {address} {copy.free}
              </>
            ) : (
              <>
                {address} {current?.state === 'RESERVED' ? copy.reserved : copy.taken}{' '}
                {current?.suggestion ? (
                  <button type="button" className={s.suggest} onClick={() => setTyped(current.suggestion ?? '')}>
                    {copy.tryThis} {current.suggestion}
                  </button>
                ) : null}
              </>
            )}
          </p>
        </div>
        {children}
        <span className={`${w.zig} ${s.torn}`} aria-hidden="true" />
      </div>
    </>
  );
}
