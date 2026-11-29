'use client';

import Link from 'next/link';
import { spinReady, useSpinState } from '../_robot/spin-state.ts';
import { Digits } from './Odometer.tsx';
import shell from '../shell.module.css';

/** The pot in whole USDT, grouped as India reads it: "1,250". */
const whole = (decimal: string) => Number.parseInt(decimal.split('.')[0] ?? '0', 10).toLocaleString('en-IN');

/**
 * The Bhai Pot in the bar's island (ADR 0037), on every page while nothing waits on the person: the pot as it stands, lit
 * and rolling as it grows, and a dot when a spin waits — one tap to Bhai's slot. Gives way to a deal waiting on you.
 */
export function IslandPot() {
  const { state } = useSpinState();
  if (!state?.enabled || state.pot === '0') return null;
  const ready = spinReady(state);
  const label = `Bhai Pot: ${state.pot} USDT${ready ? ' — a spin is waiting for you' : ''}`;
  return (
    <Link href="/robot#spin" className={shell.islandPot} aria-label={label} title={label}>
      <span className={shell.islandPotWord}>Pot</span>
      <Digits text={whole(state.pot)} className={`${shell.islandPotFigure} ${shell.led}`} />
      <span className={shell.islandPotUnit}>USDT</span>
      {ready ? <i className={shell.islandPotDot} aria-hidden="true" /> : null}
    </Link>
  );
}
