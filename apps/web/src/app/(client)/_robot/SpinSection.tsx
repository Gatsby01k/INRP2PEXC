'use client';

import { SlotFigure, SlotPanel, useBhaiSlot } from './BhaiSlot.tsx';
import { spinReady, useSpinState } from './spin-state.ts';
import shell from '../shell.module.css';
import styles from './slot.module.css';

/**
 * Bhai Pot in the robot's sheet and on `/robot` (ADR 0037): the pot as it stands, the person's coins, and — when a spin
 * waits for them — Bhai himself as the machine, the reels on his visor. Nothing while it is off.
 */
export function SpinSection() {
  const { state } = useSpinState();
  const slot = useBhaiSlot(state?.enabled ? state : null);
  if (!state) return null;
  const owed = state.due !== '0' ? <p className={styles.due}>{state.due} USDT won — {state.hasWallet ? 'INRP2P sends it to your wallet.' : 'add a TRC20 wallet under Bank & wallets to receive it.'}</p> : null;
  // Switched off: nothing to spin, but a prize still owed is still said.
  if (!state.enabled) return owed ? <section className={styles.section} aria-label="Bhai Pot" id="spin">{owed}</section> : null;
  const ready = spinReady(state);
  const left = state.dealSpins + (state.daily ? 1 : 0);
  return (
    <section className={styles.section} aria-label="Bhai Pot" id="spin">
      <div className={styles.sectionHead}>
        <span className={styles.potTag}>
          <span className={styles.potWord}>Bhai Pot</span>
          <span className={`${styles.potFigure} ${shell.led}`}>{state.pot} USDT</span>
        </span>
        <span className={styles.coins}>{state.coins.toLocaleString('en-IN')} coins</span>
      </div>
      {slot && (ready || slot.result) ? (
        <>
          <SlotFigure slot={slot} className={styles.sheetFigure} />
          <SlotPanel slot={slot} />
          {ready && left > 1 && !slot.result ? <p className={styles.left}>{left} spins waiting for you.</p> : null}
        </>
      ) : (
        <p className={styles.left}>No spin right now — every completed deal earns one, and tomorrow brings another.</p>
      )}
      {owed}
    </section>
  );
}
