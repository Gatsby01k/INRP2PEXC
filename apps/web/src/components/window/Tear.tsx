'use client';

import { type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import styles from './tear.module.css';

/** The torn edge: teeth of uneven height, always the same ones, so a slip torn halfway and back closes on itself. */
const TEETH = Array.from({ length: 60 }, (_, i) => 1.5 + 5 * Math.abs(((Math.sin(i * 12.9898) * 43758.5453) % 1)));
const STEP = 7;

/** The edge from the left to `upto`: torn that far, still printed straight after it. `under` is the slip's own side. */
function edge(width: number, upto: number, under: boolean): string[] {
  const points: string[] = [];
  for (let x = 0, i = 0; x <= width + STEP; x += STEP, i++) {
    const tooth = TEETH[i % TEETH.length]!;
    points.push(`${Math.min(x, width)}px ${x <= upto ? (under ? 5 + tooth : tooth) : under ? 12 : 0}px`);
  }
  return points;
}

const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // A phone that refuses to vibrate tears just as well.
  }
};

/** Past this much of the way the slip gives; short of it, it closes again. */
const GIVES = 0.82;
/** How long the second tap of the other way in is waited for. */
const SURE_MS = 6000;

/**
 * The stub a slip ends on, and the one act that lets the USDT go: it is torn off, left to right.
 *
 * It is a deliberate gesture for an act that cannot be taken back — nothing is released by a tap that was meant for
 * something else — and never the only way: the words under it release in two taps, for a hand, a mouse, a keyboard or a
 * screen reader that does not drag. While `locked` the stub says what is missing instead, and gives to neither.
 *
 * A hint shows once how it tears. Anything the person does cancels it first: a hint still running when a release began
 * would close the slip again under their finger.
 */
export function Tear({
  title,
  note,
  other,
  sure,
  locked,
  busy = false,
  onRelease,
  children,
}: {
  title: string;
  note: string;
  /** The other way: its words, and what its second tap says it will do. */
  other: string;
  sure: string;
  /** What has to be done before it can be torn, or null when it can. */
  locked: string | null;
  busy?: boolean;
  /** Runs once the stub is off. False puts the slip back together. */
  onRelease: () => Promise<boolean>;
  /** Between the stub and the other way: what to do when the money is not there. */
  children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const stub = useRef<HTMLDivElement>(null);
  const torn = useRef<HTMLSpanElement>(null);
  const at = useRef(0);
  const drag = useRef<{ id: number; x: number; from: number } | null>(null);
  const run = useRef(0);
  const off = useRef(false);
  const [asked, setAsked] = useState(false);

  const draw = useCallback((value: number) => {
    const el = stub.current;
    if (!el) return;
    const p = Math.max(0, Math.min(1, value));
    at.current = p;
    const width = el.offsetWidth;
    const x = p * width;
    root.current?.style.setProperty('--p', String(p));
    root.current?.style.setProperty('--x', `${x}px`);
    el.style.setProperty('--edge', `polygon(${edge(width, x - 2, false).join(',')},100% 100%,0 100%)`);
    if (torn.current) {
      torn.current.style.clipPath = x > 4 ? `polygon(0 0,${x}px 0,${edge(width, x, true).filter((q) => parseFloat(q) <= x).reverse().join(',')})` : 'polygon(0 0,0 0,0 0)';
    }
  }, []);

  /** Moves the tear by itself: back when let go early, on when it gives, there and back for the hint. */
  const glide = useCallback(
    (to: number, then?: () => void) => {
      const mine = ++run.current;
      const from = at.current;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const ms = still ? 0 : 90 + Math.abs(to - from) * 260;
      const start = performance.now();
      const frame = (now: number) => {
        if (mine !== run.current) return;
        const k = ms === 0 ? 1 : Math.min(1, (now - start) / ms);
        draw(from + (to - from) * (1 - (1 - k) ** 2));
        if (k < 1) requestAnimationFrame(frame);
        else then?.();
      };
      requestAnimationFrame(frame);
    },
    [draw],
  );

  const release = useCallback(async () => {
    if (off.current) return;
    off.current = true;
    buzz([18, 40, 30]);
    stub.current?.setAttribute('data-off', '');
    const kept = await onRelease();
    if (kept) return;
    off.current = false;
    stub.current?.removeAttribute('data-off');
    setAsked(false);
    glide(0);
  }, [glide, onRelease]);

  // Once, when the stub has become tearable and nobody has touched it, it lifts a little and lies down again.
  const hinted = useRef(false);
  useEffect(() => {
    draw(at.current);
    if (locked || hinted.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => {
      if (hinted.current || drag.current || off.current || at.current > 0) return;
      hinted.current = true;
      glide(0.1, () => glide(0));
    }, 1100);
    return () => clearTimeout(timer);
  }, [draw, glide, locked]);

  // The stub is as wide as the slip: turned on its side, the phone draws the same tear at its new width.
  useEffect(() => {
    const el = stub.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => draw(at.current));
    watch.observe(el);
    return () => watch.disconnect();
  }, [draw]);

  // Taken off the page while it was still coming off — the person said the money is not there — it lets nothing go.
  useEffect(
    () => () => {
      run.current = -1;
    },
    [],
  );

  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setAsked(false), SURE_MS);
    return () => clearTimeout(timer);
  }, [asked]);

  const taken = () => {
    hinted.current = true;
    run.current++;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (locked || busy || off.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    taken();
    drag.current = { id: e.pointerId, x: e.clientX, from: at.current };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const reach = Math.max(180, e.currentTarget.offsetWidth * 0.68);
    const p = d.from + (e.clientX - d.x) / reach;
    if (Math.floor(p * 14) !== Math.floor(at.current * 14)) buzz(4);
    draw(p);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    drag.current = null;
    if (e.type === 'pointerup' && at.current > GIVES) glide(1, () => void release());
    else glide(0);
  };

  return (
    <div className={styles.tear} ref={root} data-locked={locked ? '' : undefined} data-busy={busy || undefined}>
      <span className={styles.torn} ref={torn} aria-hidden="true" />
      <span className={styles.under} aria-hidden="true" />
      <div className={styles.stub} ref={stub} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="tear">
        <span className={styles.paper} aria-hidden="true" />
        <span className={styles.knob} aria-hidden="true">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5" />
          </svg>
        </span>
        <span className={styles.say}>
          <b>{title}</b>
          <span>{locked ?? note}</span>
        </span>
        <svg className={styles.chev} width="58" height="34" viewBox="0 0 58 34" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 6l10 11L6 28" />
          <path d="M23 6l10 11-10 11" />
          <path d="M40 6l10 11-10 11" />
        </svg>
      </div>
      <div className={styles.ways}>
        {children}
        <button
          type="button"
          className={styles.other}
          aria-disabled={Boolean(locked) || busy || undefined}
          onClick={() => {
            if (locked || busy || off.current) return;
            taken();
            drag.current = null;
            if (!asked) {
              setAsked(true);
              return;
            }
            glide(1, () => void release());
          }}
        >
          {asked ? sure : other}
        </button>
      </div>
    </div>
  );
}
