'use client';

import type { ReactNode } from 'react';
import { Amount } from '../../../../components/Amount.tsx';
import { Scout } from '../../../../components/FieldDepth.tsx';
import { RobotFigure } from '../../_assistant/RobotFigure.tsx';
import type { AssistantState } from '../../_assistant/model.ts';
import { RobotSays } from '../../_robot/RobotSays.tsx';
import type { Speech } from '../../_robot/speech.ts';
import { StateRing } from '../../_workspace/StateRing.tsx';
import shell from '../../shell.module.css';
import stage from '../../exchange/stage.module.css';
import ds from '../../trades/[tradeRef]/deal-stage.module.css';
import pay from '../../trades/[tradeRef]/payment.module.css';
import styles from './gauge.module.css';

export interface VaultPart {
  readonly label: string;
  /** The figure, already formatted ("12,168.83 USDT"). */
  readonly value: string;
  readonly note?: string | undefined;
  /** Its share of the bar, 0–1; a part without one is named in the legend only. */
  readonly share?: number | undefined;
  /** `solid`: committed. `moving`: on its way. `free`: the rest of the bar. `mark`: a level on the bar's scale. */
  readonly kind: 'solid' | 'moving' | 'free' | 'mark';
}

/** A decimal string as a number for drawing a share — never for money: the figures are printed from their strings. */
export const shareOf = (part: string, whole: string): number => {
  const w = Number(whole);
  return w > 0 ? Math.min(1, Math.max(0, Number(part) / w)) : 0;
};

/**
 * What a trader holds with INRP2P, as an instrument on the mark's orange — the stage a deal has, for a balance: the
 * state on a chip, the figure held as the monument, how it divides on a bar with each part named under it, the
 * committed share on the corner's visor ring, and Bhai saying what it means. Drawing only: every figure is the page's.
 */
export function VaultStage({
  titleId,
  chip,
  attention = false,
  ring,
  label,
  figure,
  line,
  parts,
  assistant,
  share,
  children,
}: {
  titleId: string;
  chip: string;
  /** The trader has something to do here (a shortfall): the chip is the white "your move" one. */
  attention?: boolean;
  ring: 'turn' | 'wait' | 'lock' | 'check' | 'off';
  label: string;
  figure: string;
  line?: ReactNode;
  parts: readonly VaultPart[];
  assistant: AssistantState;
  /** The corner ring: a share (0–1) and its word ("locked"). */
  share?: { readonly value: number; readonly word: string } | undefined;
  children?: ReactNode;
}) {
  const speech: Speech = { key: `${titleId}:${assistant.label}:${assistant.title}`, tone: assistant.mood === 'alert' ? 'alert' : 'calm', lines: [/[.!?]$/.test(assistant.title) ? assistant.title : `${assistant.title}.`, ...(assistant.body ? [assistant.body] : [])] };
  const bar = parts.filter((p) => p.kind !== 'mark' && p.share !== undefined);
  const mark = parts.find((p) => p.kind === 'mark' && p.share !== undefined);
  const c = 2 * Math.PI * 43;
  return (
    <section className={`${shell.brandField} ${stage.stage} ${ds.stage} ${styles.stage}`} aria-labelledby={titleId} data-robot-target="panel">
      <div className={`${stage.halo} ${ds.halo}`} aria-hidden="true">
        <i />
        <svg className={stage.haloArcs} viewBox="0 0 400 400" focusable="false">
          <path d="M 27.6 230.4 A 175 175 0 0 1 117.8 45.5" />
          <path d="M 282.2 45.5 A 175 175 0 0 1 372.4 230.4" />
          <path d="M 297.9 345 A 175 175 0 0 1 102.1 345" />
        </svg>
        <svg className={stage.haloOrbit} viewBox="0 0 400 400" focusable="false">
          <circle cx="200" cy="200" r="194" />
          <circle className={stage.haloNode} cx="32" cy="297" r="6" />
          <circle className={stage.haloNode} cx="368" cy="297" r="6" />
        </svg>
        <Scout className={stage.scout} />
      </div>
      <RobotFigure mood={assistant.mood} className={`${stage.robot} ${ds.robot}`} />

      <header className={ds.head}>
        <span className={`${stage.chip} ${ds.chip}`} data-beat={attention ? 'mine' : undefined}>
          <StateRing state={ring} className={ds.chipRing} />
          {chip}
        </span>
      </header>

      <div className={ds.move}>
        <h2 id={titleId} className={ds.label}>
          {label}
        </h2>
        <p className={ds.figure}>
          <Amount value={figure} />
        </p>
        {line ? <p className={ds.line}>{line}</p> : null}
      </div>

      {share ? (
        <span className={`${pay.ringTimer} ${styles.share}`} data-state="calm" aria-hidden="true">
          <svg viewBox="0 0 100 100" focusable="false">
            <circle className={pay.ringTrack} cx="50" cy="50" r="43" />
            <circle className={pay.ringArc} cx="50" cy="50" r="43" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0.02, share.value)))} />
          </svg>
          <span className={pay.ringText}>
            <b>{Math.round(share.value * 100)}%</b>
            <small>{share.word}</small>
          </span>
        </span>
      ) : null}

      <div className={styles.gauge}>
        {bar.length > 0 ? (
          <div className={styles.bar} aria-hidden="true">
            {bar.filter((p) => p.kind !== 'free').map((p) => (
              <i key={p.label} data-part={p.kind} style={{ width: `${(p.share! * 100).toFixed(2)}%` }} />
            ))}
            {mark ? <span className={styles.mark} style={{ left: `calc(${(mark.share! * 100).toFixed(2)}% - 1px)` }} /> : null}
          </div>
        ) : null}
        <dl className={styles.legend}>
          {parts.map((p) => (
            <div key={p.label} data-part={p.kind}>
              <dt>{p.label}</dt>
              <dd>
                <Amount value={p.value} />
              </dd>
              {p.note ? <small>{p.note}</small> : null}
            </div>
          ))}
        </dl>
      </div>

      <RobotSays speech={speech} className={ds.says} />
      {children}
    </section>
  );
}
