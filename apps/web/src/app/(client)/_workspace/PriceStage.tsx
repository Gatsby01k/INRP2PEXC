'use client';

import type { ReactNode } from 'react';
import { Amount } from '../../../components/Amount.tsx';
import { RobotFigure } from '../_assistant/RobotFigure.tsx';
import type { AssistantState } from '../_assistant/model.ts';
import { RobotSays } from '../_robot/RobotSays.tsx';
import type { Speech } from '../_robot/speech.ts';
import { type RingState, StateRing } from './StateRing.tsx';
import shell from '../shell.module.css';
import stage from '../exchange/stage.module.css';
import ds from '../trades/[tradeRef]/deal-stage.module.css';
import styles from './price-stage.module.css';

export interface PriceReading {
  readonly key: string;
  /** "You buy USDT at". */
  readonly label: string;
  /** The rate, formatted ("₹104.80"); null while there is none to print. */
  readonly figure: string | null;
  /** What stands in the figure's place without one ("Market +0.20%"). */
  readonly words?: string | undefined;
  /** The reading's own line on black glass: its offset, its limits, how long it holds. */
  readonly note: string;
  /** This side is not offered now: its figure steps back and its light goes out. */
  readonly off?: boolean | undefined;
}

/**
 * A trader's prices as an instrument on the mark's orange — the stage a deal has, for the two rates it deals at: each
 * side's rate as a monument with its own reading on black glass under it, the state on a chip, Bhai saying what it
 * means, and the page's actions at its foot. Used where prices are set (`traders/setup`) and where a desk reads its
 * day (`desk`). Drawing only: every figure is the page's.
 */
export function PriceStage({
  label,
  chip,
  ring = 'live',
  attention = false,
  mood = 'ready',
  readings,
  speech,
  live = false,
  children,
}: {
  /** The stage's accessible name. */
  label: string;
  chip: string;
  ring?: RingState;
  /** Something here waits on the viewer: the chip is the white "your move" one. */
  attention?: boolean;
  mood?: AssistantState['mood'];
  readings: readonly PriceReading[];
  speech?: Speech | null | undefined;
  /** The readings change as a form is filled: announce them politely. */
  live?: boolean;
  /** The stage's own actions, at its foot. */
  children?: ReactNode;
}) {
  return (
    <section className={`${shell.brandField} ${stage.stage} ${ds.stage} ${styles.stage}`} aria-label={label} data-robot-target="panel">
      <div className={`${stage.halo} ${ds.halo}`} aria-hidden="true">
        <i />
      </div>
      <RobotFigure mood={mood} className={`${stage.robot} ${ds.robot}`} talk />
      <header className={ds.head}>
        <span className={`${stage.chip} ${ds.chip}`} data-beat={attention ? 'mine' : undefined}>
          <StateRing state={ring} className={ds.chipRing} />
          {chip}
        </span>
      </header>
      <div className={styles.readings} {...(live ? { 'aria-live': 'polite' as const } : {})}>
        {readings.map((r) => (
          <div key={r.key} className={styles.reading} {...(r.off ? { 'data-off': '' } : {})}>
            <span className={styles.readingLabel}>{r.label}</span>
            <span className={styles.readingFigure}>{r.figure ? <Amount value={r.figure} /> : <span className={styles.words}>{r.words ?? '—'}</span>}</span>
            <span className={styles.note}>
              <i />
              {r.note}
            </span>
          </div>
        ))}
      </div>
      {speech || children ? (
        <div className={styles.foot}>
          {children}
          {speech ? <RobotSays speech={speech} className={styles.says} /> : null}
        </div>
      ) : null}
    </section>
  );
}
