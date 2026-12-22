import type { ReactNode } from 'react';
import { CopyButton } from '@inrp2p/ui';
import { shortenHash } from '@inrp2p/ui/format';
import { clock, dayMonth } from '../../../i18n/clock.ts';
import pieces from '../_workspace/workspace.module.css';
import p from './papers.module.css';

export interface Entry {
  readonly key: string;
  readonly at?: string;
  readonly what: ReactNode;
  readonly note?: ReactNode;
  /** The figure at the end of the line, already formatted. */
  readonly figure: string;
  readonly state?: string;
  readonly tone?: 'done' | 'progress' | 'hold' | 'idle';
  readonly txHash?: string | null;
}

/** "PENDING_RELEASE" as a person reads it: "Pending release". */
export const stateWords = (status: string) => (status.charAt(0) + status.slice(1).toLowerCase()).replaceAll('_', ' ');

/** The tone of an entry's state: in, on its way, or over with nothing moved. */
export const entryTone = (status: string): NonNullable<Entry['tone']> =>
  ['CREDITED', 'COMPLETED'].includes(status) ? 'done' : ['REJECTED', 'CANCELLED', 'RELEASED', 'DEBITED'].includes(status) ? 'idle' : 'progress';

/** The lines of an account, as a passbook prints them: the day, what it was, its state, and the figure. */
export function Entries({ rows, none }: { rows: readonly Entry[]; none: string }) {
  if (rows.length === 0) return <p className={p.none}>{none}</p>;
  return (
    <ul className={p.entries}>
      {rows.map((r) => (
        <li key={r.key}>
          {r.at ? (
            <time dateTime={r.at}>
              {dayMonth(r.at)} <span>{clock(r.at)}</span>
            </time>
          ) : null}
          <div>
            <b>{r.what}</b>
            {r.note || r.txHash ? (
              <small>
                {r.note}
                {r.txHash ? (
                  <span className={p.hash}>
                    {shortenHash(r.txHash)}
                    <CopyButton value={r.txHash} label="Copy transaction hash" />
                  </span>
                ) : null}
              </small>
            ) : null}
          </div>
          <span className={p.entryEnd}>
            <strong>{r.figure}</strong>
            {r.state ? (
              <span className={pieces.pill} data-tone={r.tone ?? 'idle'}>
                {r.state}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
