'use client';

import { useState } from 'react';
import { Money } from '@inrp2p/kernel';
import type { TraderHome } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { amountField } from '../../../../components/amount-field.ts';
import { useCommand } from '../../../../components/useCommand.tsx';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import { cancelWithdrawalAction, claimDepositAction, requestWithdrawalAction } from '../../../../server/actions/traders.ts';
import { useAssistantState } from '../../_assistant/state.ts';
import type { AssistantState } from '../../_assistant/model.ts';
import { Entries, entryTone, stateWords } from '../../_own/Entries.tsx';
import { PayTo } from '../../_own/PayTo.tsx';
import { Field } from '../../_workspace/Field.tsx';
import { InfoIcon } from '../../_workspace/icons.tsx';
import { exactUsdt } from '../../exchange/amounts.ts';
import { isZero, sentence, toSendUsdt, usdt } from '../_ui/format.ts';
import { LevelsCard } from '../_ui/LevelsCard.tsx';
import { InkBar } from '../_ui/Papers.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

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
  if (!working && toSend) return { mood: 'ready', label: 'Reserve', title: 'Your Security Reserve', body: `${toSendUsdt(toSend)} to send from your registered wallet, on TRON (TRC20). It proves the wallet is yours, and it stays yours.` };
  // ADR 0040: asked for none and holding none — the reserve is a way to larger deals, not something owed.
  if (optionalReserve(home)) {
    const x = home.levels?.find((l) => l.level === (home.limits?.level ?? 'NEW'))?.dealX ?? null;
    return {
      mood: 'ready', label: 'Optional', title: 'No reserve needed',
      body: `${home.limits ? `You deal up to ${usdt(home.limits.maxDeal)} a deal without one. ` : ''}${x ? `Each USDT you add here raises one deal by ${x} USDT.` : 'A reserve raises your limit at once.'}`,
    };
  }
  if (r.withdrawal) return { mood: r.withdrawal.status === 'SENT' ? 'verifying' : 'waiting', label: 'Withdrawal', title: `${usdt(r.withdrawal.amount)} on its way back`, body: r.withdrawal.status === 'SENT' ? 'Sent to your registered wallet; confirming on-chain.' : 'The desk sends it to your registered wallet.' };
  if (/[1-9]/.test(r.shortfall)) return { mood: 'alert', label: 'Top up', title: 'Your reserve is below the requirement', body: `${toSendUsdt(r.shortfall)} more is needed before new orders can be assigned.` };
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
      setFound(out.result.deposits.map((d) => `${usdt(d.amount)} ${d.status === 'CREDITED' ? 'credited to your reserve' : d.status === 'CONFIRMING' ? 'found, confirming on TRON' : 'failed on TRON'}`).join(' · '));
    }
  };
  const request = async () => {
    const out = await withdraw.run(`Withdraw ${amount} USDT`, (key) => requestWithdrawalAction({ amount }, key));
    if (out.ok) setAmount('');
  };
  useAssistantState(reserveAssistant(home));
  const some = (v: string) => /[1-9]/.test(v);
  const asked = r.required !== null && !isZero(r.required);
  const exact = toSend ? exactUsdt(Money.parse(toSend, 'USDT')) : null;
  const sum = exact && { shown: `${exact.shown} USDT`, copy: exact.copy };

  return (
    <>
      <main className={shell.main}>
        <section className={shell.card} data-tone={toSend ? 'urgent' : undefined} aria-labelledby="add-title">
          <h2 id="add-title" className={shell.cardTitle}>
            {!toSend ? 'Add to your reserve' : some(r.balance) ? 'Send the rest of your reserve' : 'Send your reserve'}
          </h2>
          {r.depositAddress ? (
            <>
              <PayTo address={r.depositAddress} amount={sum} about="To this TRC20 address, for your Security Reserve only" />
              <ul className={t.warnings}>
                <li>
                  <b>USDT on TRON (TRC20) only.</b> Another asset or another network is not credited.
                </li>
                <li>
                  <b>From your registered wallet only.</b> That is how the deposit is known to be yours.
                  {home.registered ? <span className={w.num}>{home.registered.walletAddress}</span> : null}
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
                  hint="Optional: it only shows the transfer here sooner. It counts once it is final on TRON."
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={66}
                  placeholder="64 characters"
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value.trim())}
                  action={
                    <button type="submit" className={shell.secondaryAction} data-size="sm" aria-label="Check my transfer" disabled={claim.busy || txHash.length < 64}>
                      Check
                    </button>
                  }
                />
              </form>
              {found ? (
                <p className={shell.info} role="status">
                  <InfoIcon className={shell.infoIcon} />
                  <span>{found}</span>
                </p>
              ) : null}
            </>
          ) : (
            <p className={t.under}>The address is not available right now. Try again shortly.</p>
          )}
          {claim.error ? (
            <p className={shell.error} role="alert">
              {sentence(claim.error)}
            </p>
          ) : null}
        </section>

        <section className={shell.card} aria-labelledby="history-title">
          <h2 id="history-title" className={shell.cardTitle}>
            In and out
          </h2>
          <Entries
            none="No deposits or withdrawals yet."
            rows={r.history.map((h, i) => ({
              key: `${h.at}:${i}`,
              at: h.at,
              what: h.kind === 'DEPOSIT' ? 'Deposit' : h.kind === 'WITHDRAWAL' ? 'Withdrawal' : `Held against ${h.orderRef ?? 'an order'}`,
              figure: usdt(h.amount),
              state: stateWords(h.status),
              tone: entryTone(h.status),
              txHash: h.txHash,
            }))}
          />
        </section>
      </main>

      <aside className={shell.aside} aria-label="Your reserve">
        <section className={shell.card} aria-labelledby="reserve-figures">
          <h2 id="reserve-figures" className={shell.cardTitle}>
            Held in your reserve
          </h2>
          <div className={t.pile}>
            <b className={t.figure}>{usdt(r.balance)}</b>
            {some(r.balance) ? <InkBar part={Number(r.locked)} whole={Number(r.balance)} /> : null}
            <small>
              {optionalReserve(home)
                ? 'Optional: raises your limit. Yours, and kept apart from what you trade with.'
                : some(r.balance)
                  ? 'Yours, and kept apart from what you trade with. Locked only while your orders are open.'
                  : 'Nothing in it yet. What you send stays yours.'}
            </small>
          </div>
          {some(r.balance) || asked ? (
            <dl className={w.fields}>
              <Row label="Locked for open orders" value={usdt(r.locked)} />
              {some(r.pendingRelease) ? <Row label="On its way back" value={usdt(r.pendingRelease)} /> : null}
              {some(r.applying) ? <Row label="Being applied to an order" value={usdt(r.applying)} /> : null}
              <Row label="Free to take back" value={usdt(r.available)} />
              {/* A requirement of zero (ADR 0040) is no line: nothing is asked for. */}
              {asked ? <Row label="Asked for" value={usdt(r.required!)} note={some(r.shortfall) ? `${toSendUsdt(r.shortfall)} short` : 'covered'} /> : null}
            </dl>
          ) : null}
        </section>

        <LevelsCard home={home} />

        {showWithdraw ? (
          <section className={shell.card} aria-labelledby="withdraw-title">
            <h2 id="withdraw-title" className={shell.cardTitle}>
              Withdraw
            </h2>
            {r.withdrawal ? (
              <>
                <p className={t.under}>
                  <strong>{usdt(r.withdrawal.amount)}</strong> {r.withdrawal.status === 'SENT' ? 'sent, confirming on TRON' : 'asked for'}, {dayMonth(r.withdrawal.askedAt)} {clock(r.withdrawal.askedAt)}. {r.withdrawal.ref}
                </p>
                {r.withdrawal.status === 'REQUESTED' && canWithdraw ? (
                  <button type="button" className={shell.textAction} disabled={withdraw.busy} onClick={() => void withdraw.run(`Cancel ${r.withdrawal!.ref}`, (key) => cancelWithdrawalAction({ ref: r.withdrawal!.ref }, key))}>
                    Cancel the request
                  </button>
                ) : null}
              </>
            ) : canWithdraw ? (
              <form
                className={t.form}
                onSubmit={(e) => {
                  e.preventDefault();
                  void request();
                }}
              >
                <Field
                  label="Amount"
                  adornment="USDT"
                  hint={`Up to ${usdt(r.available)} now. Sent to your registered wallet.`}
                  action={
                    some(r.available) ? (
                      <button type="button" className={shell.secondaryAction} data-size="sm" aria-label={`Use ${usdt(r.available)}`} onClick={() => setAmount(r.available)}>
                        All
                      </button>
                    ) : null
                  }
                  {...amountField('USDT', amount, setAmount)}
                />
                <button type="submit" className={w.key} data-tone="paper" data-size="md" disabled={withdraw.busy || !some(amount) || !some(r.available)}>
                  Request withdrawal
                </button>
              </form>
            ) : (
              <p className={t.under}>Your account administrator, or someone who can accept quotes for your account, can request a withdrawal.</p>
            )}
            {withdraw.error ? (
              <p className={shell.error} role="alert">
                {sentence(withdraw.error)}
              </p>
            ) : null}
          </section>
        ) : null}
      </aside>
      {claim.dialog}
      {withdraw.dialog}
    </>
  );
}

function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={w.field}>
      <dt>{label}</dt>
      <dd>
        {value}
        {note ? <small>{note}</small> : null}
      </dd>
    </div>
  );
}
