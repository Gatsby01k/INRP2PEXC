import type { DeskStatus as Status } from '@inrp2p/db';
import type { DeskDeal } from '@inrp2p/traders';
import { type RingState, StateRing } from '../../_workspace/StateRing.tsx';
import styles from '../../_workspace/workspace.module.css';

type Word = { readonly label: string; readonly tone: 'turn' | 'waiting' | 'progress' | 'hold' | 'done' | 'live' | 'neutral'; readonly ring: RingState };

const DESK: Record<Status, Word> = {
  LIVE: { label: 'Live', tone: 'live', ring: 'live' },
  PAUSED: { label: 'Paused', tone: 'waiting', ring: 'hold' },
  DRAFT: { label: 'Draft', tone: 'neutral', ring: 'wait' },
  SUSPENDED: { label: 'Suspended', tone: 'hold', ring: 'hold' },
};

function Tag({ word: { label, tone, ring } }: { word: Word }) {
  return (
    <span className={styles.pill} data-tone={tone}>
      <StateRing state={ring} className={styles.pillIcon} />
      {label}
    </span>
  );
}

/** The desk's status as a tag: its mark and its word, never colour alone. */
export const DeskStatus = ({ status }: { status: Status }) => <Tag word={DESK[status]} />;

/** A deal's state in the desk's words. In review, a payment is disputed or the client's USDT is going back: INRP2P has it (ADR 0020 §2.15). */
export function DealStatus({ deal: d }: { deal: DeskDeal }) {
  const word: Word =
    d.state === 'ASKING'
      ? { label: 'Your price', tone: 'waiting', ring: 'wait' }
      : d.state === 'COMPLETED'
        ? { label: 'Completed', tone: 'done', ring: 'done' }
        : d.state === 'CANCELLED'
          ? { label: 'Cancelled', tone: 'neutral', ring: 'off' }
          : d.stage === 'REVIEW'
            ? { label: 'With INRP2P', tone: 'hold', ring: 'hold' }
            : d.yourMove
              ? { label: 'Your move', tone: 'turn', ring: 'turn' }
              : { label: 'With them', tone: 'waiting', ring: 'wait' };
  return <Tag word={word} />;
}
