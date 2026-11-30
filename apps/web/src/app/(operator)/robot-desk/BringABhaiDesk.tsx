'use client';

import { useState } from 'react';
import type { BhaiDesk } from '@inrp2p/robot';
import { markBhaiPayoutPaidAction, setBhaiPolicyAction } from '../../../server/actions/robot-desk.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { TextField } from '../_desk/fields.tsx';
import { Chip } from '../_desk/ui.tsx';
import d from '../_desk/desk.module.css';

const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
const minorToUsdt = (minor: bigint): string => {
  const whole = minor / 1_000_000n;
  const frac = (minor % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
};

/**
 * Bring a bhai (ADR 0039) on the desk: whether it runs and its terms (the owner), how far it has spread, and the
 * withdrawals people asked for — each sent from the hot wallet and recorded here with its TRON transaction (owner,
 * finance). Every change asks for a fresh code.
 */
export function BringABhaiDesk({ desk, canConfigure, canPay }: { desk: BhaiDesk; canConfigure: boolean; canPay: boolean }) {
  const cmd = useCommand();
  const p = desk.policy;
  const [share, setShare] = useState(String(p.shareBps));
  const [months, setMonths] = useState(String(p.months));
  const [min, setMin] = useState(minorToUsdt(p.minPayoutMinor));
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const save = (label: string, change: Record<string, unknown>) => async (reason: string) =>
    (await cmd.run(label, (k) => setBhaiPolicyAction({ expectedPolicyId: p.id, reason, ...change }, k))).ok;
  const shareOk = /^\d{1,4}$/.test(share) && Number.parseInt(share, 10) <= 5000;
  const monthsOk = /^\d{1,2}$/.test(months) && Number.parseInt(months, 10) >= 1 && Number.parseInt(months, 10) <= 36;
  const minOk = /^\d{1,4}(\.\d{1,6})?$/.test(min.trim());
  const changed = share !== String(p.shareBps) || months !== String(p.months) || min.trim() !== minorToUsdt(p.minPayoutMinor);
  const on = p.programme === 'ON';

  return (
    <div className={d.stack}>
      {cmd.dialog}
      <div className={d.row}>
        <Chip tone={on ? 'success' : 'neutral'}>Programme: {on ? 'on' : 'off'}</Chip>
        <Chip tone="neutral">Share of our fee: {pct(p.shareBps)}</Chip>
        <Chip tone="neutral">For {p.months} months</Chip>
        <Chip tone="neutral">Withdraw from {minorToUsdt(p.minPayoutMinor)} USDT</Chip>
        <Chip tone="neutral">Joined: {desk.joined} · trading: {desk.withDeals}</Chip>
        <Chip tone="neutral">Earned {desk.earned} · paid {desk.paid} · owed {desk.owed} USDT</Chip>
      </div>

      {canConfigure ? (
        <>
          <div className={d.row}>
            <GuardedAction
              label={on ? 'Switch Bring a bhai off' : 'Switch Bring a bhai on'}
              tone={on ? 'danger' : 'neutral'}
              stepUp
              reasonLabel="Reason"
              minReason={10}
              consequence={on
                ? 'New invitations stop counting and deals stop earning from now; what people earned stays theirs to withdraw.'
                : 'Every person gets their own link in the app. Each account opened through one earns its inviter the share below of our fee on its deals, for the months below.'}
              busy={cmd.busy}
              onConfirm={save(on ? 'Bring a bhai off' : 'Bring a bhai on', { programme: on ? 'OFF' : 'ON' })}
            />
          </div>
          <div className={d.row}>
            <TextField label="Share of our fee, basis points" value={share} onChange={setShare} mono hint="2,000 = 20%. Up to 5,000." />
            <TextField label="Months a bhai earns" value={months} onChange={setMonths} mono hint="From joining. 1 to 36." />
            <TextField label="Least withdrawal, USDT" value={min} onChange={setMin} mono hint="A transfer costs network; 10 keeps it small." />
          </div>
          <div className={d.row}>
            <GuardedAction
              label="Save the terms"
              stepUp
              reasonLabel="Reason"
              minReason={10}
              disabled={!changed || !shareOk || !monthsOk || !minOk}
              disabledReason={!shareOk ? 'The share is a whole number of basis points, up to 5,000.' : !monthsOk ? 'From 1 to 36 months.' : !minOk ? 'An amount in USDT.' : !changed ? 'Nothing changed.' : null}
              consequence="Deals completed from the next round on earn the new share; invitations made from now run for the new months."
              busy={cmd.busy}
              onConfirm={save('Bring a bhai terms', { shareBps: Number.parseInt(share, 10), months: Number.parseInt(months, 10), minPayout: min.trim() })}
            />
          </div>
        </>
      ) : null}

      {desk.top.length > 0 ? (
        <div className={d.stackTight}>
          <span className={d.fieldLabel}>Who brings the most</span>
          {desk.top.map((t) => (
            <div key={t.client} className={d.row}>
              <strong>{t.client}</strong>
              <span>{t.joined} joined</span>
              <span className={d.muted}>{t.earned} USDT earned</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className={d.stackTight}>
        <span className={d.fieldLabel}>Withdrawals to send ({desk.payouts.length})</span>
        {desk.payouts.length === 0 ? <p className={d.muted}>Nothing waiting. A withdrawal appears here until its transfer is recorded.</p> : null}
        {desk.payouts.map((x) => {
          const hash = hashes[x.payoutId] ?? '';
          return (
            <div key={x.payoutId} className={d.row}>
              <strong>{x.amount} USDT</strong>
              <span>{x.client}</span>
              <span className={d.mono}>{x.address}</span>
              <span className={d.muted}>{new Date(x.requestedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</span>
              {canPay ? (
                <>
                  <TextField label="TRON transaction" value={hash} onChange={(v) => setHashes({ ...hashes, [x.payoutId]: v })} mono />
                  <GuardedAction
                    label="Record it sent"
                    stepUp
                    disabled={!/^[0-9a-fA-F]{64}$/.test(hash.trim())}
                    disabledReason="The transfer’s hash: 64 hex characters."
                    consequence={`${x.amount} USDT to ${x.client} is recorded as sent with this transaction. They see it sent.`}
                    busy={cmd.busy}
                    onConfirm={async () => (await cmd.run('Withdrawal recorded', (k) => markBhaiPayoutPaidAction({ payoutId: x.payoutId, txHash: hash.trim() }, k))).ok}
                  />
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
