'use client';

import { useState } from 'react';
import type { PrizeDeskDay } from '@inrp2p/robot';
import { dayLabel } from '@inrp2p/robot/super-over';
import { awardPrizeDayAction, payPrizeAction, strikeBatterAction, voidPrizeAction } from '../../../server/actions/robot-desk.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { TextField } from '../_desk/fields.tsx';
import d from '../_desk/desk.module.css';

const joined = (iso: string): string => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
const short = (address: string): string => `${address.slice(0, 6)}…${address.slice(-4)}`;

const STATE: Record<PrizeDeskDay['state'], string> = {
  AHEAD: 'Still to come',
  LIVE: 'Being played today',
  TO_CLOSE: 'Over in India: check the top, then close it',
  CLOSED: 'Closed: the places are fixed',
};

/**
 * SuperCricket's prize days on the desk (ADR 0050). Before a day is closed: its table as it stands, with what the owner
 * looks at before paying anybody — the account behind the name, when it was opened, how many innings it played, and how
 * many of them were too regular to be a hand's — and a hand to take anybody off it. Closing fixes the places (owner,
 * step-up). After it: each prize, asked for or not, recorded sent with its TRON transaction (owner or finance, step-up),
 * or not paid, with why. The USDT leaves the owner's own wallet, outside INRP2P; nothing here sends anything.
 */
export function PrizeDesk({ days, canConfigure, canPay, canStrike }: { days: readonly PrizeDeskDay[]; canConfigure: boolean; canPay: boolean; canStrike: boolean }) {
  const cmd = useCommand();
  const [hashes, setHashes] = useState<Record<string, string>>({});
  if (days.length === 0) return null;

  return (
    <>
      {cmd.dialog}
      {days.map((day) => (
        <div key={day.day} className={d.stackTight} data-testid={`prize-day-${day.day}`}>
          <p className={d.eyebrowLine}>
            Prize · {dayLabel(day.day)} · {day.usdt} USDT to the top {day.places}
          </p>
          <p className={d.fieldHint}>
            {STATE[day.state]}
            {day.state === 'CLOSED' ? ` · ${day.paid} USDT sent · ${day.owed} USDT asked for and not sent yet · asked for by ${dayLabel(day.claimBy)}` : ''}
          </p>

          {day.state === 'TO_CLOSE' && canConfigure ? (
            <GuardedAction
              label="Close the day and fix the places"
              trigger="primary"
              stepUp
              testId={`prize-close-${day.day}`}
              consequence={`The top ${day.places} as they stand now become the winners, each with their prize, and each is told to ask for it by ${dayLabel(day.claimBy)}. Take anybody off the table first: after this the places do not move. A prize you do not pay is marked on its own.`}
              busy={cmd.busy}
              onConfirm={async () => (await cmd.run('Day closed', (k) => awardPrizeDayAction({ day: day.day }, k))).ok}
            />
          ) : null}

          {day.standing.length === 0 && day.state !== 'AHEAD' && day.state !== 'CLOSED' ? <p className={d.fieldHint}>Nobody on that day’s table.</p> : null}
          {day.standing.map((r) => (
            <div key={r.userId} className={d.listRow}>
              <strong>#{r.place}</strong>
              <span>{r.name}</span>
              <span className={d.muted}>
                {r.runs} runs · {r.usdt} USDT
              </span>
              <span className={d.muted}>
                {r.client ?? 'no open account'} · since {joined(r.joinedAt)} · {r.innings} innings
                {r.tooTrue > 0 ? ` · ${r.tooTrue} too regular` : ''}
              </span>
              {canStrike ? (
                <GuardedAction
                  label="Take off the table"
                  tone="danger"
                  reasonLabel="Reason"
                  minReason={5}
                  consequence={`${r.name} leaves every table until put back, and the places below move up one.`}
                  busy={cmd.busy}
                  onConfirm={async (reason) => (await cmd.run('Taken off the table', (k) => strikeBatterAction({ userId: r.userId, reason }, k))).ok}
                />
              ) : null}
            </div>
          ))}

          {day.awards.map((a) => {
            const hash = hashes[a.id] ?? '';
            return (
              <div key={a.id} className={d.listRow} data-status={a.status}>
                <strong>#{a.place}</strong>
                <span>{a.name}</span>
                <span className={d.muted}>
                  {a.runs} runs · {a.usdt} USDT · {a.client ?? 'no open account'} · {a.innings} innings{a.tooTrue > 0 ? ` · ${a.tooTrue} too regular` : ''}
                </span>
                {a.status === 'AWARDED' ? <span className={d.muted}>Not asked for yet</span> : null}
                {a.status === 'CLAIMED' && a.address ? (
                  <span className={d.mono} title={a.address}>
                    {a.address}
                  </span>
                ) : null}
                {a.status === 'PAID' && a.txHash ? (
                  <a className={d.mono} href={`https://tronscan.org/#/transaction/${a.txHash}`} target="_blank" rel="noreferrer">
                    Sent · {short(a.txHash)}
                  </a>
                ) : null}
                {a.status === 'VOID' ? <span className={d.muted}>Not paid: {a.voidReason}</span> : null}
                {a.status === 'CLAIMED' && canPay ? (
                  <>
                    <TextField label="TRON transaction" value={hash} onChange={(v) => setHashes({ ...hashes, [a.id]: v })} mono />
                    <GuardedAction
                      label="Record it sent"
                      stepUp
                      disabled={!/^[0-9a-fA-F]{64}$/.test(hash.trim())}
                      disabledReason="Paste the transaction’s 64-character hash first."
                      consequence={`${a.usdt} USDT to ${a.name} at ${a.address ? short(a.address) : 'their wallet'}, sent from your own wallet, is recorded with this transaction. ${a.name} is told.`}
                      busy={cmd.busy}
                      onConfirm={async () => (await cmd.run('Prize recorded sent', (k) => payPrizeAction({ awardId: a.id, txHash: hash.trim() }, k))).ok}
                    />
                  </>
                ) : null}
                {(a.status === 'AWARDED' || a.status === 'CLAIMED') && canConfigure ? (
                  <GuardedAction
                    label="Don’t pay"
                    tone="danger"
                    stepUp
                    reasonLabel="Reason"
                    minReason={5}
                    consequence={`${a.name}’s ${a.usdt} USDT is not paid, and nobody moves up into #${a.place}. ${a.name} sees that it was not paid.`}
                    busy={cmd.busy}
                    onConfirm={async (reason) => (await cmd.run('Prize not paid', (k) => voidPrizeAction({ awardId: a.id, reason }, k))).ok}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
