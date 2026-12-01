'use client';

import { useState } from 'react';
import type { BhaiDesk } from '@inrp2p/robot';
import { markBhaiPayoutPaidAction, setBhaiPolicyAction } from '../../../server/actions/robot-desk.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { TextField } from '../_desk/fields.tsx';
import { Figures, SwitchCard } from '../_desk/ui.tsx';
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
    <>
    {cmd.dialog}
    <SwitchCard
      icon="gift"
      title="Bring a bhai"
      about={`Everyone gets their own invite link. Whoever opens an account through it earns their inviter ${pct(p.shareBps)} of our fee on their deals for ${p.months} months, withdrawn in USDT.`}
      on={on}
      action={
        canConfigure ? (
          <GuardedAction
            label={on ? 'Switch Bring a bhai off' : 'Switch Bring a bhai on'}
            tone={on ? 'danger' : 'neutral'}
            trigger={on ? 'secondary' : 'primary'}
            stepUp
            reasonLabel="Reason"
            minReason={10}
            consequence={on
              ? 'New invitations stop counting and deals stop earning from now; what people earned stays theirs to withdraw.'
              : 'Every person gets their own link in the app. Each account opened through one earns its inviter the share below of our fee on its deals, for the months below.'}
            busy={cmd.busy}
            onConfirm={save(on ? 'Bring a bhai off' : 'Bring a bhai on', { programme: on ? 'OFF' : 'ON' })}
          />
        ) : null
      }
    >
      <Figures
        label="Bring a bhai so far"
        items={[
          { key: 'j', label: 'joined through a link', value: desk.joined },
          { key: 't', label: 'of them trading', value: desk.withDeals },
          { key: 'e', label: 'USDT earned by inviters', value: desk.earned },
          { key: 'p', label: 'USDT paid out', value: desk.paid },
          { key: 'o', label: 'USDT still owed', value: desk.owed, ...(Number(desk.owed) > 0 ? { tone: 'warning' as const } : {}) },
        ]}
      />

      {canConfigure ? (
        <>
          <p className={d.eyebrowLine}>The terms</p>
          <div className={d.settings}>
            <TextField label="Share of our fee" aside="basis points" value={share} onChange={setShare} mono hint={shareOk ? `${pct(Number.parseInt(share, 10))} of our fee. Up to 5,000 (50%).` : '2,000 = 20%. Up to 5,000.'} />
            <TextField label="A bhai earns for" aside="months" value={months} onChange={setMonths} mono hint="From the day they joined. 1 to 36." />
            <TextField label="Least withdrawal" aside="USDT" value={min} onChange={setMin} mono hint="A transfer costs network; 10 keeps it small." />
          </div>
          <div className={d.settingsFoot}>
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
          <p className={d.eyebrowLine}>Who brings the most</p>
          {desk.top.map((t) => (
            <div key={t.client} className={d.listRow}>
              <strong>{t.client}</strong>
              <span>{t.joined} joined</span>
              <span className={d.muted}>{t.earned} USDT earned</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className={d.stackTight}>
        <p className={d.eyebrowLine}>Withdrawals to send ({desk.payouts.length})</p>
        {desk.payouts.length === 0 ? <p className={d.fieldHint}>Nothing waiting. A withdrawal appears here until its transfer is recorded.</p> : null}
        {desk.payouts.map((x) => {
          const hash = hashes[x.payoutId] ?? '';
          return (
            <div key={x.payoutId} className={d.listRow}>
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
    </SwitchCard>
    </>
  );
}
