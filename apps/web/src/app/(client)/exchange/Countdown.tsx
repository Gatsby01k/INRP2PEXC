'use client';

import { useRef } from 'react';
import { awakeMsBetween } from '@inrp2p/kernel';
import { EXPIRING_THRESHOLD_MS } from '@inrp2p/ui';
import { formatCountdown, formatIstTime } from '@inrp2p/ui/format';
import { Digits } from '../_workspace/Odometer.tsx';
import styles from './exchange.module.css';
import stage from './stage.module.css';

const R = 10;
const C = 2 * Math.PI * R;

/**
 * How long the quote is still held: one thin arc in the brand's orange that runs down to nothing, the time left
 * inside it, turning amber in the last seconds — never flashing. Drawn against the whole time the desk held it for
 * (sent → expiry), on the database's clock.
 */
export function Countdown({ sentAt, expiresAt, now, variant = 'pill', label, awake = false }: {
  sentAt: Date | null;
  expiresAt: Date;
  now: number;
  variant?: 'pill' | 'ring';
  /** What the time is for, as a screen reader says it ("Send within"): a deal's step is not a price held. */
  label?: string | undefined;
  /** ADR 0047: time that runs only while India is awake — in the night the figure stands still, as the clock does. */
  awake?: boolean;
}) {
  const span = (from: number, to: number): number => (awake ? awakeMsBetween(from, to) : to - from);
  const first = useRef(Math.max(1, span(now, expiresAt.getTime())));
  const total = sentAt ? Math.max(1, span(sentAt.getTime(), expiresAt.getTime())) : first.current;
  const remaining = Math.max(0, span(now, expiresAt.getTime()));
  const fraction = Math.min(1, remaining / total);
  if (variant === 'ring') {
    // The stage's visor: a disc of the robot's black glass, the ring running down round the time left, both lit.
    const r = 35;
    const c = 2 * Math.PI * r;
    return (
      <span className={stage.ringTimer} data-state={remaining <= EXPIRING_THRESHOLD_MS ? 'expiring' : 'held'} role="timer" aria-live="off">
        <svg viewBox="0 0 84 84" aria-hidden="true" focusable="false">
          <circle className={stage.ringTrack} cx="42" cy="42" r={r} />
          <circle className={stage.ringArc} cx="42" cy="42" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} />
        </svg>
        <Digits text={formatCountdown(remaining)} down className={stage.ringTime} />
        <span className="ix-visually-hidden">{label ? `${label} ${formatCountdown(remaining)}, until ${formatIstTime(expiresAt)}` : `, held until ${formatIstTime(expiresAt)}`}</span>
      </span>
    );
  }
  return (
    <span className={styles.timer} data-state={remaining <= EXPIRING_THRESHOLD_MS ? 'expiring' : 'held'} role="timer" aria-live="off">
      <svg className={styles.timerRing} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle className={styles.timerTrack} cx="12" cy="12" r={R} />
        <circle className={styles.timerArc} cx="12" cy="12" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - fraction)} />
      </svg>
      <span className={styles.timerText}>
        <Digits text={formatCountdown(remaining)} down className={styles.timerTime} />
        <span className={styles.timerLabel}>held</span>
      </span>
      <span className="ix-visually-hidden">, held until {formatIstTime(expiresAt)}</span>
    </span>
  );
}
