'use client';

import { useState } from 'react';
import type { SpinDesk } from '@inrp2p/robot';
import { addToSpinPotAction, markSpinPaidAction, setSpinPolicyAction } from '../../../server/actions/robot-desk.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { TextField } from '../_desk/fields.tsx';
import { Chip } from '../_desk/ui.tsx';
import d from '../_desk/desk.module.css';

const usdtOk = (v: string) => /^\d{1,5}(\.\d{1,6})?$/.test(v.trim());
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;

/**
 * Bhai Pot (ADR 0037) on the desk: whether people can spin, the pot's share of each completed deal's take and the two
 * prizes (the owner); money put into the pot and won prizes recorded as paid, with the TRON transaction (owner, finance).
 * Every change asks for a fresh code and a reason.
 */
export function BhaiPotDesk({ desk, canConfigure, canPay }: { desk: SpinDesk; canConfigure: boolean; canPay: boolean }) {
  const cmd = useCommand();
  const p = desk.policy;
  const [share, setShare] = useState(String(p.potShareBps));
  const [six, setSix] = useState(minorToUsdt(p.prizeSixMinor));
  const [rupees, setRupees] = useState(minorToUsdt(p.prizeRupeesMinor));
  const [add, setAdd] = useState('');
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const save = (label: string, change: Record<string, unknown>) => async (reason: string) =>
    (await cmd.run(label, (k) => setSpinPolicyAction({ expectedPolicyId: p.id, reason, ...change }, k))).ok;
  const shareOk = /^\d{1,4}$/.test(share) && Number.parseInt(share, 10) <= 5000;
  const changed = share !== String(p.potShareBps) || six !== minorToUsdt(p.prizeSixMinor) || rupees !== minorToUsdt(p.prizeRupeesMinor);

  return (
    <div className={d.stack}>
      {cmd.dialog}
      <div className={d.row}>
        <Chip tone={p.spins === 'ON' ? 'success' : 'neutral'}>Spins: {p.spins === 'ON' ? 'on' : 'off'}</Chip>
        <Chip tone="neutral">Pot: {desk.pot} USDT</Chip>
        <Chip tone="neutral">Share of each deal’s take: {pct(p.potShareBps)}</Chip>
        <Chip tone="neutral">6 6 6: {p.prizeSixMinor > 0n ? `${minorToUsdt(p.prizeSixMinor)} USDT` : '100 coins'}</Chip>
        <Chip tone="neutral">₹ ₹ ₹: {p.prizeRupeesMinor > 0n ? `${minorToUsdt(p.prizeRupeesMinor)} USDT` : '100 coins'}</Chip>
        <Chip tone="neutral">Spins today: {desk.spinsToday}</Chip>
        <Chip tone="neutral">Paid out: {desk.paidOut} USDT</Chip>
      </div>

      {canConfigure ? (
        <>
          <div className={d.row}>
            <GuardedAction
              label={p.spins === 'ON' ? 'Switch spins off' : 'Switch spins on'}
              tone={p.spins === 'ON' ? 'danger' : 'neutral'}
              stepUp
              reasonLabel="Reason"
              minReason={10}
              consequence={p.spins === 'ON'
                ? 'Nobody can spin until it is on again; spins already earned wait. Prizes already won are still owed.'
                : 'Every deal completed from now earns its client a spin, and every person one a day. Spins pay coins, and the prizes and the pot as set here.'}
              busy={cmd.busy}
              onConfirm={save(p.spins === 'ON' ? 'Spins off' : 'Spins on', { spins: p.spins === 'ON' ? 'OFF' : 'ON' })}
            />
          </div>
          <div className={d.row}>
            <TextField label="Pot share, basis points of each deal’s take" value={share} onChange={setShare} mono hint="100 = 1%. Up to 5,000." />
            <TextField label="Prize for 6 6 6, USDT" value={six} onChange={setSix} mono hint="0 pays 100 coins instead." />
            <TextField label="Prize for ₹ ₹ ₹, USDT" value={rupees} onChange={setRupees} mono hint="0 pays 100 coins instead." />
          </div>
          <div className={d.row}>
            <GuardedAction
              label="Save the pot’s share and the prizes"
              stepUp
              reasonLabel="Reason"
              minReason={10}
              disabled={!changed || !shareOk || !usdtOk(six) || !usdtOk(rupees)}
              disabledReason={!shareOk ? 'The share is a whole number of basis points, up to 5,000.' : !usdtOk(six) || !usdtOk(rupees) ? 'Prizes are amounts in USDT.' : !changed ? 'Nothing changed.' : null}
              consequence="The next spin pays the prizes as set; the share applies to deals completed from the next round on. Odds: 6 6 6 is 1 in 100 spins, ₹ ₹ ₹ 3 in 100."
              busy={cmd.busy}
              onConfirm={save('Pot share and prizes', { potShareBps: Number.parseInt(share, 10), prizeSix: six.trim(), prizeRupees: rupees.trim() })}
            />
          </div>
        </>
      ) : null}

      {canPay ? (
        <div className={d.row}>
          <TextField label="Put into the Bhai Pot, USDT" value={add} onChange={setAdd} mono hint="Starts the pot, or makes it news." />
          <GuardedAction
            label="Add to the pot"
            stepUp
            reasonLabel="Reason"
            minReason={10}
            disabled={!usdtOk(add) || /^0*(\.0*)?$/.test(add.trim())}
            disabledReason={!usdtOk(add) ? 'An amount in USDT.' : null}
            consequence={`The pot grows by ${add || '…'} USDT at once, on every page that shows it. Three Bhai take it all.`}
            busy={cmd.busy}
            onConfirm={async (reason) => (await cmd.run('Added to the pot', (k) => addToSpinPotAction({ amount: add.trim(), reason }, k))).ok}
          />
        </div>
      ) : null}

      <div className={d.stackTight}>
        <span className={d.fieldLabel}>Prizes to pay ({desk.due.length})</span>
        {desk.due.length === 0 ? <p className={d.muted}>Nothing owed. Prizes won appear here until their transfer is recorded.</p> : null}
        {desk.due.map((x) => {
          const hash = hashes[x.spinId] ?? '';
          return (
            <div key={x.spinId} className={d.row}>
              <Chip tone="warning">{x.outcome === 'JACKPOT' ? 'Bhai Pot' : x.outcome === 'SIX' ? '6 6 6' : '₹ ₹ ₹'}</Chip>
              <strong>{x.prize} USDT</strong>
              <span>{x.client}</span>
              <span className={d.mono}>{x.wallet ?? 'no wallet yet'}</span>
              <span className={d.muted}>{new Date(x.wonAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</span>
              {canPay ? (
                <>
                  <TextField label="TRON transaction" value={hash} onChange={(v) => setHashes({ ...hashes, [x.spinId]: v })} mono />
                  <GuardedAction
                    label="Record it paid"
                    stepUp
                    disabled={!/^[0-9a-fA-F]{64}$/.test(hash.trim())}
                    disabledReason="The transfer’s hash: 64 hex characters."
                    consequence={`${x.prize} USDT to ${x.client} is recorded as paid with this transaction. The client sees it paid.`}
                    busy={cmd.busy}
                    onConfirm={async () => (await cmd.run('Prize recorded paid', (k) => markSpinPaidAction({ spinId: x.spinId, txHash: hash.trim() }, k))).ok}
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

function minorToUsdt(minor: bigint): string {
  const whole = minor / 1_000_000n;
  const frac = (minor % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}
