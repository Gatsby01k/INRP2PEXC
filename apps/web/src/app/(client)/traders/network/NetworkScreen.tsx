'use client';

import { useState } from 'react';
import type { TraderNetworkView } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { useCommand } from '../../../../components/useCommand.tsx';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import { cancelNetworkWithdrawalAction, claimNetworkDepositAction, requestNetworkWithdrawalAction } from '../../../../server/actions/traders.ts';
import { useAssistantState } from '../../_assistant/state.ts';
import type { AssistantState } from '../../_assistant/model.ts';
import { Entries, entryTone, stateWords } from '../../_own/Entries.tsx';
import { PayTo } from '../../_own/PayTo.tsx';
import { Field } from '../../_workspace/Field.tsx';
import { InfoIcon } from '../../_workspace/icons.tsx';
import { isZero, sentence, trx } from '../_ui/format.ts';
import { InkBar } from '../_ui/Papers.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

function networkAssistant(n: TraderNetworkView): AssistantState {
  if (n.withdrawal) return { mood: 'waiting', label: 'Withdrawal', title: `${trx(n.withdrawal.amount)} on its way back`, body: n.withdrawal.status === 'APPROVED' ? 'Approved; the signer is sending it to your registered wallet.' : 'The desk approves it, then it is sent to your registered wallet.' };
  if (n.mode === 'GASFREE') return { mood: 'ready', label: 'Network', title: 'Nothing to prepay', body: 'Each deal pays its own network in USDT, through GasFree. No TRX needed.' };
  if (!n.perOrder) return { mood: 'waiting', label: 'Network fees', title: 'Fees are being updated', body: 'New orders resume as soon as the exchange has current TRON fees.' };
  if (n.short) return { mood: 'alert', label: 'Top up', title: 'Not enough TRX for a new order', body: `An order holds up to ${trx(n.perOrder)} until it finishes. Send TRX from your registered wallet.` };
  return { mood: 'ready', label: 'Network deposit', title: `${trx(n.available)} free`, body: n.ordersCovered !== null ? `Enough for ${n.ordersCovered} more ${n.ordersCovered === 1 ? 'order' : 'orders'} at today’s fees.` : 'Ready for your next order.' };
}

/** Who bears an order's transfer costs, in the order's own words; nothing where the figure says it all. */
function orderNote(o: TraderNetworkView['orders'][number]): string | null {
  if (o.open) return 'Held until it finishes';
  if (isZero(o.spent)) return 'Nothing spent, the hold is free again';
  if (!isZero(o.yours)) return `${trx(o.yours)} is yours: the USDT went back because your side was not completed`;
  return null;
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
  useAssistantState(networkAssistant(n));
  const gasfree = n.mode === 'GASFREE';
  const some = (v: string) => /[1-9]/.test(v);

  return (
    <>
      <main className={shell.main}>
        {gasfree ? (
          <section className={shell.card} aria-label="How the network deposit works">
            <h2 className={shell.cardTitle}>Nothing to prepay</h2>
            <p className={t.under}>
              Each deal pays its own network in USDT, through GasFree, and the fee is shown in the deal before you agree. {some(n.balance) ? 'The TRX left here is yours: take it back to your registered wallet.' : 'No TRX is needed.'}
            </p>
          </section>
        ) : (
          <section className={shell.card} data-tone={n.short ? 'urgent' : undefined} aria-labelledby="add-title">
            <h2 id="add-title" className={shell.cardTitle}>
              Add TRX
            </h2>
            {n.depositAddress ? (
              <>
                {n.short && n.perOrder ? <p className={t.figure}>At least {trx(n.perOrder)}</p> : null}
                <PayTo address={n.depositAddress} about="To this TRON address, for your network deposit only" />
                <ul className={t.warnings}>
                  <li>
                    <b>TRX only.</b> USDT or any token sent here is not credited.
                  </li>
                  <li>
                    <b>From your registered wallet only.</b> The wallet it comes from is how it is known to be yours.
                    <span className={w.num}>{n.registeredWallet}</span>
                  </li>
                </ul>
                <form
                  className={t.form}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void check();
                  }}
                >
                  <Field
                    label="Transaction hash (TxID)"
                    hint="Hand it in once TRON has made the transfer final, about a minute after you send."
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={66}
                    placeholder="64 characters"
                    value={txHash}
                    onChange={(e) => setTxHash(e.target.value.trim())}
                  />
                  <button type="submit" className={w.key} data-tone="black" data-size="md" aria-busy={claim.busy} disabled={claim.busy || txHash.replace(/^0x/, '').length !== 64}>
                    {claim.busy ? 'Reading TRON…' : 'Credit my TRX'}
                  </button>
                </form>
                {found ? (
                  <p className={shell.info} role="status">
                    <InfoIcon className={shell.infoIcon} />
                    <span>{found}</span>
                  </p>
                ) : null}
              </>
            ) : (
              <p className={t.under}>The network deposit address is not available yet. INRP2P has been told. Please try again later.</p>
            )}
            {claim.error ? (
              <p className={shell.error} role="alert">
                {sentence(claim.error)}
              </p>
            ) : null}
          </section>
        )}

        <section className={shell.card} aria-labelledby="orders-title">
          <h2 id="orders-title" className={shell.cardTitle}>
            Network costs by order
          </h2>
          <Entries
            none="No orders have used the deposit yet."
            rows={n.orders.map((o) => ({
              key: o.orderRef,
              what: `${o.side === 'BUY_USDT' ? 'Buy' : 'Sell'} order ${o.orderRef}`,
              note: orderNote(o),
              figure: trx(o.open ? o.held : o.spent),
              state: o.open ? 'Held' : 'Settled',
              tone: o.open ? ('progress' as const) : ('done' as const),
            }))}
          />
        </section>

        <section className={shell.card} aria-labelledby="history-title">
          <h2 id="history-title" className={shell.cardTitle}>
            In and out
          </h2>
          <Entries
            none="No TRX deposited yet."
            rows={n.history.map((h, i) => ({
              key: `${h.at}:${i}`,
              at: h.at,
              what: h.kind === 'DEPOSIT' ? 'Deposit' : h.kind === 'WITHDRAWAL' ? 'Withdrawal' : 'Correction by INRP2P',
              note: h.note,
              figure: trx(h.amount),
              state: stateWords(h.status),
              tone: entryTone(h.status),
              txHash: h.txHash,
            }))}
          />
        </section>
      </main>

      <aside className={shell.aside} aria-label="Your network deposit">
        <section className={shell.card} aria-labelledby="network-figures">
          <h2 id="network-figures" className={shell.cardTitle}>
            In your deposit
          </h2>
          <div className={t.pile}>
            <b className={t.figure}>{trx(n.balance)}</b>
            {some(n.balance) ? <InkBar part={Number(n.held)} whole={Number(n.balance)} /> : null}
            <small>Pays TRON for the USDT sent on your orders. Kept apart from your Security Reserve.</small>
          </div>
          <dl className={w.fields}>
            <div className={w.field}>
              <dt>Held for open orders</dt>
              <dd>{trx(n.held)}</dd>
            </div>
            <div className={w.field}>
              <dt>Free for new orders</dt>
              <dd>
                {trx(n.available)}
                {n.ordersCovered !== null ? <small>{`about ${n.ordersCovered} at today’s fees`}</small> : null}
              </dd>
            </div>
          </dl>
          {gasfree ? null : (
            <p className={t.under}>
              Each order holds {n.perOrder ? `up to ${trx(n.perOrder)}` : 'its worst case'} until it finishes. What its transfers burn is your cost of the deal, and the rest is free again.
            </p>
          )}
        </section>

        <section className={shell.card} aria-labelledby="withdraw-title">
          <h2 id="withdraw-title" className={shell.cardTitle}>
            Withdraw
          </h2>
          {n.withdrawal ? (
            <>
              <p className={t.under}>
                <strong>{trx(n.withdrawal.amount)}</strong> {n.withdrawal.status === 'APPROVED' ? 'approved, being sent' : 'asked for'}, {dayMonth(n.withdrawal.askedAt)} {clock(n.withdrawal.askedAt)}. {n.withdrawal.ref}
              </p>
              {n.withdrawal.status === 'REQUESTED' && canAct ? (
                <button type="button" className={shell.textAction} disabled={withdraw.busy} onClick={() => void withdraw.run(`Cancel ${n.withdrawal!.ref}`, (key) => cancelNetworkWithdrawalAction({ withdrawalId: n.withdrawal!.id }, key))}>
                  Cancel the request
                </button>
              ) : null}
            </>
          ) : canAct ? (
            <form
              className={t.form}
              onSubmit={(e) => {
                e.preventDefault();
                void request();
              }}
            >
              <Field
                label="Amount"
                adornment="TRX"
                inputMode="decimal"
                autoComplete="off"
                hint={`Up to ${trx(n.available)}, less the transfer’s own fee. Sent to your registered wallet.`}
                value={amount}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d.]/g, '');
                  if (/^\d*(\.\d{0,6})?$/.test(v)) setAmount(v);
                }}
              />
              <button type="submit" className={w.key} data-tone="paper" data-size="md" disabled={withdraw.busy || !validAmount}>
                Request withdrawal
              </button>
            </form>
          ) : (
            <p className={t.under}>Someone who can accept quotes for your account can request a withdrawal.</p>
          )}
          {withdraw.error ? (
            <p className={shell.error} role="alert">
              {sentence(withdraw.error)}
            </p>
          ) : null}
        </section>
      </aside>
      {claim.dialog}
      {withdraw.dialog}
    </>
  );
}
