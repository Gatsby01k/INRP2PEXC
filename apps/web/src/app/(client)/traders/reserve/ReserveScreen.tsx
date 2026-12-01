'use client';

import { useState } from 'react';
import { Money } from '@inrp2p/kernel';
import type { TraderHome } from '@inrp2p/traders';
import { CopyButton, DepositAddress, sanitizeAmountInput } from '@inrp2p/ui';
import { formatIstDateTime, shortenHash } from '@inrp2p/ui/format';
import { useCommand } from '../../../../components/useCommand.tsx';
import { cancelWithdrawalAction, claimDepositAction, requestWithdrawalAction } from '../../../../server/actions/traders.ts';
import { useAssistantState } from '../../_assistant/AssistantPanel.tsx';
import type { AssistantState } from '../../_assistant/model.ts';
import { InfoIcon } from '../../_workspace/icons.tsx';
import { isZero, sentence, usdt } from '../_ui/format.ts';
import { LevelsCard } from '../_ui/LevelsCard.tsx';
import { VaultStage, type VaultPart, shareOf } from '../_ui/VaultStage.tsx';
import shell from '../../shell.module.css';
import styles from '../traders.module.css';

/** What is still to send: the shortfall once working; under review, what the programme's reserve leaves to send. */
function toSendOf(home: TraderHome): string | null {
  const r = home.reserve!;
  const working = home.state === 'APPROVED' || home.state === 'PAUSED';
  const v = working ? r.shortfall : (home.review?.reserveToSend ?? null);
  return v && /[1-9]/.test(v) ? v : null;
}

/** ADR 0040: the trader is asked for no reserve and holds none — whatever it adds is its own choice. */
function optionalReserve(home: TraderHome): boolean {
  const r = home.reserve!;
  const asked = home.state === 'APPROVED' || home.state === 'PAUSED' ? r.required : home.programmeReserve;
  return asked !== null && isZero(asked) && isZero(r.balance) && r.withdrawal === null;
}

function reserveAssistant(home: TraderHome): AssistantState {
  const r = home.reserve!;
  const working = home.state === 'APPROVED' || home.state === 'PAUSED';
  const toSend = toSendOf(home);
  if (!working && toSend) return { mood: 'ready', label: 'Reserve', title: 'Your Security Reserve', body: `${usdt(toSend)} to send from your registered wallet, on TRON (TRC20). It proves the wallet is yours, and it stays yours.` };
  // ADR 0040: asked for none and holding none — the reserve is a way to larger deals, not something owed.
  if (optionalReserve(home)) {
    const x = home.levels?.find((l) => l.level === (home.limits?.level ?? 'NEW'))?.dealX ?? null;
    return {
      mood: 'ready', label: 'Optional', title: 'No reserve needed',
      body: `${home.limits ? `You deal up to ${usdt(home.limits.maxDeal)} a deal without one. ` : ''}${x ? `Each USDT you add here raises one deal by ${x} USDT.` : 'A reserve raises your limit at once.'}`,
    };
  }
  if (r.withdrawal) return { mood: r.withdrawal.status === 'SENT' ? 'verifying' : 'waiting', label: 'Withdrawal', title: `${usdt(r.withdrawal.amount)} on its way back`, body: r.withdrawal.status === 'SENT' ? 'Sent to your registered wallet; confirming on-chain.' : 'The desk sends it to your registered wallet.' };
  if (/[1-9]/.test(r.shortfall)) return { mood: 'alert', label: 'Top up', title: 'Your reserve is below the requirement', body: `${usdt(r.shortfall)} more is needed before new orders can be assigned.` };
  if (r.engaged) return { mood: 'ready', label: 'Locked', title: `${usdt(r.locked)} locked`, body: 'It protects your open orders and anything unresolved on them.' };
  return { mood: 'ready', label: 'Reserve', title: `${usdt(r.balance)} held`, body: 'Nothing is locked while you are off with no open orders.' };
}

/**
 * The reserve, from the ledger: held, locked, available, on its way back. Adding to it is a transfer from the
 * trader's registered wallet to the one reserve address every trader uses (D-17), credited when final on TRON —
 * whether or not the trader has been approved yet: topping up is not admission to trading. The wallet the USDT came
 * from is what makes it this trader's; a transaction hash handed in only shows it here sooner. Taking back is a
 * request the desk fulfils to the same registered wallet — never more than is free, never the locked part.
 */
export function ReserveScreen({ home }: { home: TraderHome }) {
  const r = home.reserve!;
  const claim = useCommand();
  const withdraw = useCommand();
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [found, setFound] = useState<string | null>(null);
  const canWithdraw = home.canAct || home.canApply;
  const toSend = toSendOf(home);
  // Nothing to take back and nothing on its way: the withdrawal form is noise until there is.
  const showWithdraw = r.withdrawal !== null || /[1-9]/.test(r.available);
  const check = async () => {
    setFound(null);
    const out = await claim.run('Check your transfer', (key) => claimDepositAction({ txHash }, key));
    if (out.ok) {
      setTxHash('');
      setFound(out.result.deposits.map((d) => `${usdt(d.amount)} ${d.status === 'CREDITED' ? 'credited to your reserve' : d.status === 'CONFIRMING' ? 'found — confirming on TRON' : 'failed on TRON'}`).join(' · '));
    }
  };
  const request = async () => {
    const out = await withdraw.run(`Withdraw ${amount} USDT`, (key) => requestWithdrawalAction({ amount }, key));
    if (out.ok) setAmount('');
  };
  const assistant = reserveAssistant(home);
  useAssistantState(assistant);
  const some = (v: string) => /[1-9]/.test(v);
  const short = some(r.shortfall);
  // The reserve as it divides: what backs open orders, what is on its way back, what is free — and the level required.
  const parts: VaultPart[] = [
    { kind: 'solid', label: 'Locked', value: usdt(r.locked), share: shareOf(r.locked, r.balance), note: r.engaged ? 'backs your open orders' : 'nothing locked now' },
    ...(some(r.pendingRelease) ? [{ kind: 'moving' as const, label: 'On its way back', value: usdt(r.pendingRelease), share: shareOf(r.pendingRelease, r.balance), note: 'to your registered wallet' }] : []),
    ...(some(r.applying) ? [{ kind: 'moving' as const, label: 'Being applied', value: usdt(r.applying), share: shareOf(r.applying, r.balance), note: 'for an order the other side waits on' }] : []),
    { kind: 'free', label: 'Free to withdraw', value: usdt(r.available), share: shareOf(r.available, r.balance) },
    // A requirement of zero (ADR 0040) is no mark on the bar: nothing is asked for.
    ...(r.required && !isZero(r.required) ? [{ kind: 'mark' as const, label: 'Required', value: usdt(r.required), ...(Number(r.balance) >= Number(r.required) ? { share: shareOf(r.required, r.balance) } : {}), note: short ? `${usdt(r.shortfall)} short` : 'covered' }] : []),
  ];

  const addSection = (
          <section className={shell.card} aria-labelledby="add-title">
            <h2 id="add-title" className={shell.cardTitle}>
              {toSend ? `Send ${usdt(toSend)}` : 'Add to your reserve'}
            </h2>
            {r.depositAddress ? (
              <>
                <DepositAddress address={r.depositAddress} amount={toSend ? Money.parse(toSend, 'USDT') : null} network="TRC20" tradeRef={home.ref ?? ''} purpose="reserve" showQr framed={false} />
                <p className={styles.note}>
                  Send only from your registered wallet{home.registered ? <> <span className="ix-num">{home.registered.walletAddress}</span></> : null} — that is how the deposit is known to be yours. It counts once it is final on TRON, approved or not yet.
                </p>
                <form
                  className={styles.editForm}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void check();
                  }}
                >
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Transaction hash (TxID)</span>
                    <span className={styles.inputBox}>
                      <input className={styles.input} autoComplete="off" spellCheck={false} maxLength={66} placeholder="64 characters" value={txHash} onChange={(e) => setTxHash(e.target.value.trim())} />
                    </span>
                    <span className={styles.fieldHint}>Optional — only shows it here sooner.</span>
                  </label>
                  <div className={styles.formActions}>
                    <button type="submit" className={shell.secondaryAction} disabled={claim.busy || txHash.length < 64}>
                      Check my transfer
                    </button>
                  </div>
                </form>
                {found ? (
                  <p className={shell.info} role="status">
                    <InfoIcon className={shell.infoIcon} />
                    <span>{found}</span>
                  </p>
                ) : null}
              </>
            ) : (
              <p className={styles.note}>The address is not available right now. Try again shortly.</p>
            )}
            {claim.error ? (
              <p className={shell.error} role="alert">
                {sentence(claim.error)}
              </p>
            ) : null}
          </section>
  );

  return (
    <>
      <main className={shell.main}>
        {/* What is still to send comes first: it is the one thing to do here. */}
        {toSend ? addSection : null}
        <VaultStage
          titleId="reserve-figures"
          chip={short ? 'Top up to take orders' : r.withdrawal ? 'A withdrawal is on its way' : optionalReserve(home) ? 'Optional: raises your limit' : r.engaged ? 'Locked while you trade' : 'Nothing locked'}
          attention={short}
          ring={short ? 'turn' : r.withdrawal ? 'wait' : r.engaged ? 'lock' : 'off'}
          label="Held in your reserve"
          figure={usdt(r.balance)}
          line="Yours, kept apart from what you trade with. Locked only while your orders are open."
          parts={parts}
          assistant={assistant}
          share={some(r.balance) ? { value: shareOf(r.locked, r.balance), word: 'locked' } : undefined}
        />

        <LevelsCard home={home} />

        <div className={styles.stack}>
          {toSend ? null : addSection}
          {showWithdraw ? (
          <section className={shell.card} aria-labelledby="withdraw-title">
            <h2 id="withdraw-title" className={shell.cardTitle}>
              Withdraw
            </h2>
            {r.withdrawal ? (
              <>
                <p className={shell.info}>
                  <InfoIcon className={shell.infoIcon} />
                  <span>
                    {r.withdrawal.ref}: {usdt(r.withdrawal.amount)} {r.withdrawal.status === 'SENT' ? 'sent, confirming on-chain' : 'requested'} · {formatIstDateTime(new Date(r.withdrawal.askedAt))}
                  </span>
                </p>
                {r.withdrawal.status === 'REQUESTED' && canWithdraw ? (
                  <div className={styles.formActions}>
                    <button type="button" className={shell.textAction} disabled={withdraw.busy} onClick={() => void withdraw.run(`Cancel ${r.withdrawal!.ref}`, (key) => cancelWithdrawalAction({ ref: r.withdrawal!.ref }, key))}>
                      Cancel the request
                    </button>
                  </div>
                ) : null}
              </>
            ) : canWithdraw ? (
              <form
                className={styles.editForm}
                onSubmit={(e) => {
                  e.preventDefault();
                  void request();
                }}
              >
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Amount</span>
                  <span className={styles.inputBox}>
                    <span className={styles.inputAffix}>USDT</span>
                    <input className={styles.input} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => { const v = sanitizeAmountInput(e.target.value, 'USDT'); if (v !== null) setAmount(v); }} />
                  </span>
                  <span className={styles.fieldHint}>Up to {usdt(r.available)} now. Sent to your registered wallet.</span>
                </label>
                <div className={styles.formActions}>
                  <button type="submit" className={shell.secondaryAction} disabled={withdraw.busy || !/[1-9]/.test(amount) || !/[1-9]/.test(r.available)}>
                    Request withdrawal
                  </button>
                  {/[1-9]/.test(r.available) ? (
                    <button type="button" className={shell.textAction} onClick={() => setAmount(r.available)}>
                      Use {usdt(r.available)}
                    </button>
                  ) : null}
                </div>
              </form>
            ) : (
              <p className={styles.note}>Your account administrator, or someone who can accept quotes for your account, can request a withdrawal.</p>
            )}
            {withdraw.error ? (
              <p className={shell.error} role="alert">
                {sentence(withdraw.error)}
              </p>
            ) : null}
          </section>
          ) : null}
        </div>

        <section className={shell.card} aria-labelledby="history-title">
          <h2 id="history-title" className={shell.cardTitle}>
            History
          </h2>
          {r.history.length === 0 ? (
            <p className={styles.note}>No deposits or withdrawals yet.</p>
          ) : (
            <ul className={styles.evidence}>
              {r.history.map((h, i) => (
                <li key={`${h.at}:${i}`}>
                  <span className={styles.orderText}>
                    <span className={styles.orderMain}>
                      {h.kind === 'DEPOSIT' ? 'Deposit' : h.kind === 'WITHDRAWAL' ? 'Withdrawal' : `Held against ${h.orderRef ?? 'an order'}`} · {usdt(h.amount)}
                    </span>
                    <span className={styles.orderMeta}>
                      {formatIstDateTime(new Date(h.at))}
                      {h.txHash ? ` · ${shortenHash(h.txHash)}` : ''}
                    </span>
                  </span>
                  <span className={styles.next}>
                    <span className={styles.pill} data-tone={h.status === 'CREDITED' || h.status === 'COMPLETED' ? 'done' : ['REJECTED', 'CANCELLED', 'RELEASED'].includes(h.status) ? 'neutral' : 'waiting'}>
                      <span className={styles.pillDot} aria-hidden="true" />
                      {(h.status.charAt(0) + h.status.slice(1).toLowerCase()).replaceAll('_', ' ')}
                    </span>
                    {h.txHash ? <CopyButton value={h.txHash} label="Copy transaction hash" /> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      {claim.dialog}
      {withdraw.dialog}
    </>
  );
}
