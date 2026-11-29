'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import type { SpinResult, SpinState } from '@inrp2p/robot';
import type { RobotMood } from '../../(public)/_landing/robot/cues.ts';
import { visorDisplay } from '../../(public)/_landing/robot/display.ts';
import { RobotFigure } from '../_assistant/RobotFigure.tsx';
import { playSpinAction } from '../../../server/actions/spin.ts';
import { spinsChanged } from './spin-state.ts';
import { BLANK, attractPos, indexOf, reelRows, spinLength, spinPlan, spinPos, textRows } from './reels.ts';
import styles from './slot.module.css';

/*
 * Bhai Pot (ADR 0037) on Bhai himself: his visor is the slot machine and his antenna its lever. The reels run on the
 * same LED matrix his eyes and his words are drawn on (`display.ts`) — on the live figure by its shader, on the still
 * one by its overlay — so it is his face that turns into the machine and, when the reels have said what they paid,
 * his face that comes back, smiling. The server draws the result; the reels only show it.
 */

type Source = (now: number) => readonly string[];

/** Who drives Bhai's visor: the last to ask has it; when it lets go, the one before it has it back. */
const drivers: { id: symbol; source: Source | null }[] = [];
function apply(): void {
  const top = [...drivers].reverse().find((d) => d.source);
  visorDisplay.play(top?.source ?? null);
}
function drive(id: symbol, source: Source | null): void {
  const i = drivers.findIndex((x) => x.id === id);
  if (i >= 0) drivers.splice(i, 1);
  drivers.push({ id, source });
  apply();
}
function release(id: symbol): void {
  const i = drivers.findIndex((x) => x.id === id);
  if (i >= 0) drivers.splice(i, 1);
  apply();
}

const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const MONEY = new Set(['JACKPOT', 'SIX', 'RUPEES']);
/** How fast the reels run, in symbols a second, before the answer is in — about as fast as a spin starts. */
const RUN = 55;
/** How long the visor keeps what a spin paid before Bhai's face comes back. */
const SHOW_MS = 6_000;

/** What a spin paid, on his visor: a win blinks, says its word, and holds the reels; coins hold the reels and say how many. */
function paidSource(final: readonly number[], r: SpinResult, t0: number): Source {
  const reels = reelRows(final);
  const word = textRows(r.outcome === 'JACKPOT' ? 'POT!' : r.outcome === 'SIX' ? 'SIX!' : r.outcome === 'RUPEES' ? '₹₹₹' : `+${r.coins}`);
  const money = MONEY.has(r.outcome);
  return (now) => {
    const t = now - t0;
    if (money) {
      if (t < 1_100) return Math.floor(t / 140) % 2 ? BLANK : reels;
      if (t < 3_300) return word;
      return reels;
    }
    if (t < 1_400) return reels;
    if (t < 2_900) return word;
    return reels;
  };
}

function said(r: SpinResult, hasWallet: boolean): { big: string; small: string; money: boolean } {
  const send = hasWallet ? 'INRP2P sends it to your wallet.' : 'Add a TRC20 wallet under Bank & wallets to receive it.';
  switch (r.outcome) {
    case 'JACKPOT':
      return { big: `BHAI POT! ${r.prize} USDT`, small: `The whole pot is yours. ${send}`, money: true };
    case 'SIX':
      return { big: `SIX! ${r.prize} USDT`, small: `Three sixes. ${send}`, money: true };
    case 'RUPEES':
      return { big: `₹ ₹ ₹ — ${r.prize} USDT`, small: `Three rupees. ${send}`, money: true };
    case 'TRIPLE':
      return { big: `Three in a row · +${r.coins} coins`, small: 'Bhai coins, kept on your account.', money: false };
    case 'PAIR':
      return { big: `+${r.coins} coins`, small: 'Two alike.', money: false };
    default:
      return { big: `+${r.coins} coins`, small: 'Every spin pays something.', money: false };
  }
}

export interface BhaiSlotControl {
  readonly state: SpinState;
  readonly tradeRef: string | undefined;
  /** A spin can be played now. */
  readonly can: boolean;
  readonly busy: boolean;
  readonly result: SpinResult | null;
  readonly error: string | null;
  /** How far the antenna is pulled down, in px. */
  readonly pull: number;
  /** Spins this person still has (without a deal, the sheet offers the next one). */
  readonly left: number;
  spin(): void;
  again(): void;
  readonly lever: {
    onPointerDown(e: React.PointerEvent): void;
    onPointerMove(e: React.PointerEvent): void;
    onPointerUp(): void;
    onPointerCancel(): void;
    onClick(e: React.MouseEvent): void;
  };
}

/**
 * The slot's state, and Bhai's visor while it is shown: the reels idling as a machine while a spin waits (one reel
 * stepping at a time, so they never pose as a win), running the moment the antenna is pulled, stopping one after
 * another on the server's result, then what it paid — and his face again. `tradeRef` plays that deal's spin; without
 * it, the next one the person has. Null without a state.
 */
export function useBhaiSlot(state: SpinState | null, tradeRef?: string): BhaiSlotControl | null {
  const id = useRef<symbol>(Symbol('bhai-slot')).current;
  const pos = useRef<number[]>([0, 1, 2]);
  const going = useRef(false);
  /** This page played the spin shown: what the server says it paid then is already on the visor. */
  const mine = useRef(false);
  const start = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pull, setPull] = useState(0);
  const left = state ? state.dealSpins + (state.daily ? 1 : 0) : 0;
  const can = Boolean(state?.enabled) && !busy && result === null && (tradeRef ? state?.deal?.status === 'READY' : left > 0);

  // A deal's spin already played shows what it paid, on his visor too.
  const spun = tradeRef && state?.deal?.status === 'SPUN' ? state.deal.result : null;
  useEffect(() => {
    if (!spun || going.current || mine.current) return;
    setResult(spun);
    pos.current = spun.reels.map(indexOf);
    const reels = reelRows(pos.current);
    drive(id, () => reels);
  }, [spun, id]);

  // A spin waiting: his face is the machine, idling.
  useEffect(() => {
    if (!can) return;
    const rest = pos.current.map(Math.round);
    const t0 = performance.now();
    drive(id, (now) => {
      const p = still() ? rest : attractPos(rest, now - t0);
      pos.current = p;
      return reelRows(p);
    });
  }, [can, id]);

  // Nothing to show: his face back.
  useEffect(() => {
    if (!can && !busy && result === null) release(id);
  }, [can, busy, result, id]);
  useEffect(() => () => release(id), [id]);

  if (!state) return null;

  const spin = async () => {
    if (!can || going.current) return;
    going.current = true;
    setBusy(true);
    setError(null);
    // The reels start at once and run until the answer is in.
    const from = pos.current.slice();
    const t0 = performance.now();
    drive(id, (now) => {
      const p = still() ? from : from.map((f) => f + ((now - t0) / 1000) * RUN);
      pos.current = p;
      return reelRows(p);
    });
    const out = await playSpinAction(tradeRef ? { tradeRef } : {}, crypto.randomUUID());
    if (!out.ok) {
      pos.current = pos.current.map(Math.round);
      setError(out.message);
      setBusy(false);
      going.current = false;
      return;
    }
    const plan = spinPlan(pos.current, out.result.reels);
    const t1 = performance.now();
    drive(id, (now) => {
      const p = still() ? [...plan.to] : spinPos(plan, now - t1);
      pos.current = p;
      return reelRows(p);
    });
    await wait(still() ? 0 : spinLength(plan) + 120);
    pos.current = plan.to.slice();
    mine.current = true;
    drive(id, paidSource(plan.to, out.result, performance.now()));
    setResult(out.result);
    setBusy(false);
    going.current = false;
    spinsChanged();
    // Then his face again, smiling.
    await wait(SHOW_MS);
    release(id);
  };

  return {
    state,
    tradeRef,
    can,
    busy,
    result,
    error,
    pull,
    left,
    spin: () => void spin(),
    again: () => {
      mine.current = false;
      setResult(null);
      setError(null);
    },
    lever: {
      // The antenna is the lever: hold it, pull him down, let go — or just tap it.
      onPointerDown: (e) => {
        if (!can) return;
        start.current = e.clientY;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      },
      onPointerMove: (e) => {
        if (start.current === null) return;
        setPull(Math.max(0, Math.min(26, e.clientY - start.current)));
      },
      onPointerUp: () => {
        if (start.current === null) return;
        start.current = null;
        setPull(0);
        void spin();
      },
      onPointerCancel: () => {
        start.current = null;
        setPull(0);
      },
      // From the keyboard: a click no pointer made.
      onClick: (e) => {
        if (e.detail === 0) void spin();
      },
    },
  };
}

/** The lever on Bhai's antenna: a ring that calls while a spin waits; pulled, he dips and the reels run. */
export function SlotLever({ slot }: { slot: BhaiSlotControl }) {
  return (
    <button
      type="button"
      className={styles.lever}
      data-ready={slot.can || undefined}
      disabled={!slot.can}
      aria-label="Pull Bhai’s antenna to spin"
      {...slot.lever}
    >
      <i className={styles.leverRing} aria-hidden="true" />
    </button>
  );
}

/** The style that makes a figure of Bhai dip with his antenna. */
export const pullStyle = (slot: BhaiSlotControl): CSSProperties => ({ ['--pull' as string]: `${slot.pull}px` }) as CSSProperties;

/** The class that lets any figure of Bhai dip with his antenna (DealStage gives it to the stage's own robot). */
export const SLOT_FIGURE = styles.figure;

/** Bhai's still figure as the machine (the page may have him live elsewhere): the reels on his visor, the lever on his antenna. */
export function SlotFigure({ slot, mood = 'ready', className }: { slot: BhaiSlotControl; mood?: RobotMood; className?: string | undefined }) {
  return (
    <RobotFigure mood={slot.result ? 'success' : mood} live={false} visor className={`${styles.figure} ${styles.stand}${className ? ` ${className}` : ''}`} style={pullStyle(slot)}>
      <SlotLever slot={slot} />
    </RobotFigure>
  );
}

const oneIn = (perMillion: number) => {
  const p = perMillion / 10_000;
  return p >= 1 ? `${p} in 100` : `1 in ${Math.round(1_000_000 / perMillion).toLocaleString('en-IN')}`;
};

/** What the slot says under Bhai, the button that spins it, and the odds, one tap away. */
export function SlotPanel({ slot, size = 'sheet', className }: { slot: BhaiSlotControl; size?: 'stage' | 'sheet'; className?: string | undefined }) {
  const { state, result, error } = slot;
  const s = result ? said(result, state.hasWallet) : null;
  return (
    <div className={`${styles.panel}${className ? ` ${className}` : ''}`} data-size={size}>
      <div className={styles.out} aria-live="polite">
        {s ? (
          <>
            <b className={styles.big} data-money={s.money || undefined}>{s.big}</b>
            <span className={styles.small}>
              {s.small}
              {s.money && !state.hasWallet ? (
                <>
                  {' '}
                  <Link href="/destinations">Add a wallet</Link>
                </>
              ) : null}
            </span>
            <span className="ix-visually-hidden">Reels: {result!.reels.join(', ')}</span>
          </>
        ) : error ? (
          <span className={styles.small} role="alert">{error}</span>
        ) : (
          <>
            <b className={styles.big}>{slot.tradeRef ? 'This deal earned a spin' : 'Your spin is ready'}</b>
            <span className={`${styles.small} ${styles.hint}`}>Pull my antenna — every spin pays something.</span>
          </>
        )}
      </div>

      {result === null ? (
        <button type="button" className={styles.spin} onClick={slot.spin} disabled={!slot.can} aria-busy={slot.busy || undefined}>
          {slot.busy ? 'Spinning…' : 'Spin'}
        </button>
      ) : !slot.tradeRef && slot.left > 0 && !slot.busy ? (
        <button type="button" className={styles.spin} onClick={slot.again}>
          Spin again
        </button>
      ) : null}

      <details className={styles.odds}>
        <summary>The odds</summary>
        <ul>
          <li><span>Bhai Bhai Bhai — the Bhai Pot ({state.pot} USDT)</span><span>{oneIn(state.odds.JACKPOT)}</span></li>
          <li><span>6 6 6 — {state.prizes.six ? `${state.prizes.six} USDT` : '100 coins'}</span><span>{oneIn(state.odds.SIX)}</span></li>
          <li><span>₹ ₹ ₹ — {state.prizes.rupees ? `${state.prizes.rupees} USDT` : '100 coins'}</span><span>{oneIn(state.odds.RUPEES)}</span></li>
          <li><span>Any other three — 100 coins</span><span>{oneIn(state.odds.TRIPLE)}</span></li>
          <li><span>Two alike — 50 coins</span><span>{oneIn(state.odds.PAIR)}</span></li>
          <li><span>Any other spin — 10 coins</span><span>the rest</span></li>
        </ul>
        <p>Spins are earned — one per completed deal and one a day — and never sold. Nobody can lose money on a spin.</p>
      </details>
    </div>
  );
}
