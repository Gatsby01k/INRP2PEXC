'use client';

import { useState } from 'react';
import type { TraderNetworkView } from '@inrp2p/traders';
import { CopyButton, DepositAddress } from '@inrp2p/ui';
import { formatIstDateTime, shortenHash } from '@inrp2p/ui/format';
import { useCommand } from '../../../../components/useCommand.tsx';
import { cancelNetworkWithdrawalAction, claimNetworkDepositAction, requestNetworkWithdrawalAction } from '../../../../server/actions/traders.ts';
import { useAssistantState } from '../../_assistant/AssistantPanel.tsx';
import type { AssistantState } from '../../_assistant/model.ts';
import { InfoIcon } from '../../_workspace/icons.tsx';
import { isZero, sentence, sideTitle, trx } from '../_ui/format.ts';
import { VaultStage, type VaultPart, shareOf } from '../_ui/VaultStage.tsx';
import shell from '../../shell.module.css';
import styles from '../traders.module.css';

function networkAssistant(n: TraderNetworkView): AssistantState {
  if (n.withdrawal) return { mood: 'waiting', label: 'Withdrawal', title: `${trx(n.withdrawal.amount)} on its way back`, body: n.withdrawal.status === 'APPROVED' ? 'Approved; the signer is sending it to your registered wallet.' : 'The desk approves it, then it is sent to your registered wallet.' };
  if (n.mode === 'GASFREE') return { mood: 'ready', label: 'Network', title: 'Nothing to prepay', body: 'Each deal pays its own network in USDT, through GasFree. No TRX needed.' };
  if (!n.perOrder) return { mood: 'waiting', label: 'Network fees', title: 'Fees are being updated', body: 'New orders resume as soon as the exchange has current TRON fees.' };
  if (n.short) return { mood: 'alert', label: 'Top up', title: 'Not enough TRX for a new order', body: `An order holds up to ${trx(n.perOrderNeed ?? n.perOrder.BUY_USDT)} until it finishes. Send TRX from your registered wallet.` };
  return { mood: 'ready', label: 'Network deposit', title: `${trx(n.available)} free`, body: n.ordersCovered !== null ? `Enough for ${n.ordersCovered} more ${n.ordersCovered === 1 ? 'order' : 'orders'} at today’s fees.` : 'Ready for your next order.' };
}

/** A clause about who bears an order's transfer costs, in the order's own words. */
function orderOutcome(o: TraderNetworkView['orders'][number]): string {
  if (o.open) return `${trx(o.held)} held until it finishes`;
  if (isZero(o.spent)) return 'Nothing spent; the hold is free again';
  if (!isZero(o.yours)) return `${trx(o.spent)} spent · ${trx(o.yours)} yours: the USDT went back because your side was not completed`;
  return `${trx(o.spent)} spent`;
}

/**
 * The network deposit (ADR 0017 §2): the TRX the exchange's signer burns to send USDT for this trader's orders — top-ups
 * of each deal address, never anyone else's money and never the Security Reserve. Every order holds its worst case from
 * acceptance; what its transfers actually burn is spent: a deal's network is the trader's cost. Adding TRX is a transfer from the registered wallet to the budget wallet; taking it back is
 * a request the desk approves, to the same wallet, never more than is free.
 */
export function NetworkScreen({ network: n, canAct }: { network: TraderNetworkView; canAct: boolean }) {
  const claim = useCommand();
  const withdraw = useCommand();
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [found, setFound] = useState<string | null>(null);
  const check = async () => {
    setFound(null);
    const out = await claim.run('Check your TRX transfer', (key) => claimNetworkDepositAction({ txHash }, key));
    if (out.ok) {
      setTxHash('');
      setFound(out.result.credited ? `${trx(out.result.amount)} credited to your network deposit` : `${trx(out.result.amount)} was already credited`);
    }
  };
  const request = async () => {
    const out = await withdraw.run(`Withdraw ${amount} TRX`, (key) => requestNetworkWithdrawalAction({ amount }, key));
    if (out.ok) setAmount('');
  };
  const validAmount = /^\d+(\.\d{1,6})?$/.test(amount) && /[1-9]/.test(amount);
  const assistant = networkAssistant(n);
  useAssistantState(assistant);
  const gasfree = n.mode === 'GASFREE';
  const parts: VaultPart[] = [
    { kind: 'solid', label: 'Held for open orders', value: trx(n.held), share: shareOf(n.held, n.balance), note: 'the most their transfers can cost' },
    { kind: 'free', label: 'Free for new orders', value: trx(n.available), share: shareOf(n.available, n.balance), note: n.ordersCovered !== null ? `about ${n.ordersCovered} ${n.ordersCovered === 1 ? 'order' : 'orders'} at today’s fees` : undefined },
  ];

  return (
    <>
      <main className={shell.main}>
        <VaultStage
          titleId="network-figures"
          chip={n.withdrawal ? 'A withdrawal is on its way' : gasfree ? 'Nothing to prepay' : n.short ? 'Top up to take orders' : 'Ready for your orders'}
          attention={!gasfree && !n.withdrawal && n.short}
          ring={n.withdrawal ? 'wait' : gasfree ? 'off' : n.short ? 'turn' : 'lock'}
          label="Network deposit · TRX"
          figure={trx(n.balance)}
          line={gasfree ? 'Each deal pays its own network in USDT, through GasFree. What is left here is yours to take back.' : 'Pays TRON for the USDT sent on your orders. Kept apart from your Security Reserve.'}
          parts={parts}
          assistant={assistant}
          share={/[1-9]/.test(n.balance) ? { value: shareOf(n.held, n.balance), word: 'held' } : undefined}
        />
        <section className={shell.card} aria-label="How the network deposit works">
          {n.mode === 'GASFREE' ? (
            <p className={styles.note}>
              Your deals no longer use this deposit: each one pays its own network in USDT through GasFree, out of the deal itself — a transfer costs GasFree’s fee,
              shown in the deal before you agree to it. Whatever TRX is left here stays yours: withdraw it to your registered wallet below.
            </p>
          ) : (
          <p className={styles.note}>
            Sending USDT on TRON burns TRX. For your orders it comes from this deposit, not from your Security Reserve or anyone else’s money: each order holds
            {n.perOrder ? <> up to <span className="ix-num">{trx(n.perOrder.BUY_USDT)}</span> (Buy USDT: paying you, or returning the client’s USDT) or <span className="ix-num">{trx(n.perOrder.SELL_USDT)}</span> (Sell USDT)</> : ' its worst case'} until it finishes, and the rest is free again. What your transfers burn is your cost of the deal. A return caused by your side not being completed is yours.
          </p>
          )}
        </section>

        <div className={styles.stack}>
          {n.mode === 'GASFREE' ? null : (
          <section className={shell.card} aria-labelledby="add-title">
            <h2 id="add-title" className={shell.cardTitle}>
              Add TRX
            </h2>
            {n.depositAddress ? (
              <>
                <DepositAddress
                  address={n.depositAddress}
                  amountText={n.short && n.perOrderNeed ? trx(n.perOrderNeed) : null}
                  network="TRC20"
                  tradeRef=""
                  purpose="network"
                  showQr
                  framed={false}
                />
                <p className={styles.note}>
                  Send from your registered wallet <span className="ix-num">{n.registeredWallet}</span>: the wallet it comes from is how the TRX is credited to you. Then hand in the transaction hash once TRON has made it final (about a minute).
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
                  </label>
                  <div className={styles.formActions}>
                    <button type="submit" className={shell.secondaryAction} aria-busy={claim.busy} disabled={claim.busy || txHash.replace(/^0x/, '').length !== 64}>
                      {claim.busy ? 'Reading TRON…' : 'Credit my TRX'}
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
              <p className={styles.note}>The network deposit address is not available yet. The desk has been told; please try again later.</p>
            )}
            {claim.error ? (
              <p className={shell.error} role="alert">
                {sentence(claim.error)}
              </p>
            ) : null}
          </section>
          )}

          <section className={shell.card} aria-labelledby="withdraw-title">
            <h2 id="withdraw-title" className={shell.cardTitle}>
              Withdraw
            </h2>
            {n.withdrawal ? (
              <>
                <p className={shell.info}>
                  <InfoIcon className={shell.infoIcon} />
                  <span>
                    {n.withdrawal.ref}: {trx(n.withdrawal.amount)} {n.withdrawal.status === 'APPROVED' ? 'approved, being sent' : 'requested'} · {formatIstDateTime(new Date(n.withdrawal.askedAt))}
                  </span>
                </p>
                {n.withdrawal.status === 'REQUESTED' && canAct ? (
                  <div className={styles.formActions}>
                    <button type="button" className={shell.textAction} disabled={withdraw.busy} onClick={() => void withdraw.run(`Cancel ${n.withdrawal!.ref}`, (key) => cancelNetworkWithdrawalAction({ withdrawalId: n.withdrawal!.id }, key))}>
                      Cancel the request
                    </button>
                  </div>
                ) : null}
              </>
            ) : canAct ? (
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
                    <span className={styles.inputAffix}>TRX</span>
                    <input className={styles.input} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); if (/^\d*(\.\d{0,6})?$/.test(v)) setAmount(v); }} />
                  </span>
                  <span className={styles.fieldHint}>Up to {trx(n.available)}, less the transfer’s own fee. Sent to your registered wallet.</span>
                </label>
                <div className={styles.formActions}>
                  <button type="submit" className={shell.secondaryAction} disabled={withdraw.busy || !validAmount}>
                    Request withdrawal
                  </button>
                </div>
              </form>
            ) : (
              <p className={styles.note}>Someone who can accept quotes for your account can request a withdrawal.</p>
            )}
            {withdraw.error ? (
              <p className={shell.error} role="alert">
                {sentence(withdraw.error)}
              </p>
            ) : null}
          </section>
        </div>

        <section className={shell.card} aria-labelledby="orders-title">
          <h2 id="orders-title" className={shell.cardTitle}>
            Network costs by order
          </h2>
          {n.orders.length === 0 ? (
            <p className={styles.note}>No orders have used the deposit yet.</p>
          ) : (
            <ul className={styles.evidence}>
              {n.orders.map((o) => (
                <li key={o.orderRef}>
                  <span className={styles.orderText}>
                    <span className={styles.orderMain}>
                      {o.orderRef} · {sideTitle(o.side)}
                    </span>
                    <span className={styles.orderMeta}>{orderOutcome(o)}</span>
                  </span>
                  <span className={styles.next}>
                    <span className={styles.pill} data-tone={o.open ? 'waiting' : 'done'}>
                      <span className={styles.pillDot} aria-hidden="true" />
                      {o.open ? 'Held' : 'Settled'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={shell.card} aria-labelledby="history-title">
          <h2 id="history-title" className={shell.cardTitle}>
            Deposits and withdrawals
          </h2>
          {n.history.length === 0 ? (
            <p className={styles.note}>No TRX deposited yet.</p>
          ) : (
            <ul className={styles.evidence}>
              {n.history.map((h, i) => (
                <li key={`${h.at}:${i}`}>
                  <span className={styles.orderText}>
                    <span className={styles.orderMain}>
                      {h.kind === 'DEPOSIT' ? 'Deposit' : h.kind === 'WITHDRAWAL' ? 'Withdrawal' : 'Correction by the desk'} · {trx(h.amount)}
                    </span>
                    <span className={styles.orderMeta}>
                      {formatIstDateTime(new Date(h.at))}
                      {h.txHash ? ` · ${shortenHash(h.txHash)}` : ''}
                      {h.note ? ` · ${h.note}` : ''}
                    </span>
                  </span>
                  <span className={styles.next}>
                    <span className={styles.pill} data-tone={h.status === 'CREDITED' || h.status === 'COMPLETED' ? 'done' : ['REJECTED', 'CANCELLED', 'DEBITED'].includes(h.status) ? 'neutral' : 'waiting'}>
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
