'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCommand } from '../../../../components/useCommand.tsx';
import { proposeSettlementChangeAction } from '../../../../server/actions/traders.ts';
import { AssistantPanel } from '../../_assistant/AssistantPanel.tsx';
import type { AssistantState } from '../../_assistant/model.ts';
import { ArrowIcon, CheckIcon, InfoIcon } from '../../_workspace/icons.tsx';
import { BankMark, RailMark, TronMark, UsdtOnTron } from '../../../../components/PayMarks.tsx';
import { MarkArt } from '../../../../components/MarkArt.tsx';
import { sentence } from '../_ui/format.ts';
import {
  type BankDraft, type WalletDraft, BankFields, EMPTY_BANK, EMPTY_WALLET, OWNERSHIP_TEXT, WalletFields, bankComplete, bankPayload, walletComplete, walletPayload,
} from '../_ui/SettlementFields.tsx';
import shell from '../../shell.module.css';
import styles from '../traders.module.css';
import routes from '../../destinations/destinations.module.css';

/**
 * The form behind "Submit a new bank account or wallet" (`trader.propose_settlement_change`). Where a trader is paid is
 * changed only by someone who confirms it is them now (ADR 0026: a factor other than the sign-in — the command asks, and
 * `useCommand` offers the factors in place). Once approved, the new details wait out the programme's hold (ADR 0024),
 * every member is told, and the current details keep settling every order until then.
 */
export function SettlementChange({ working, current, bankMark, openOrders, holdHours, children }: {
  working: boolean;
  current: { bank: string | null; wallet: string | null };
  /** The registered bank's own mark and rails, for the picture of where the trader is paid. */
  bankMark?: { readonly ifsc: string; readonly name: string; readonly rails: readonly string[] } | undefined;
  openOrders: number;
  holdHours: number;
  /** ADR 0029: the trader's UPI IDs, in the same column — they are added and checked on their own, with no hold. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const { run, busy, error, dialog } = useCommand();
  const [changeBank, setChangeBank] = useState(false);
  const [changeWallet, setChangeWallet] = useState(false);
  const [bank, setBank] = useState<BankDraft>(EMPTY_BANK);
  const [wallet, setWallet] = useState<WalletDraft>(EMPTY_WALLET);
  const [owned, setOwned] = useState(false);
  const ready = (changeBank || changeWallet) && (!changeBank || bankComplete(bank)) && (!changeWallet || walletComplete(wallet)) && owned;

  const submit = async () => {
    const out = await run('Submit new settlement details', (key) =>
      proposeSettlementChangeAction({ ...(changeBank ? { bank: bankPayload(bank) } : {}), ...(changeWallet ? { wallet: walletPayload(wallet) } : {}), confirmOwnership: owned }, key),
    );
    if (out.ok) router.push('/traders');
  };

  const hold = holdHours === 1 ? '1 hour' : `${holdHours} hours`;
  const assistant: AssistantState = {
    mood: 'ready',
    label: 'Settlement details',
    title: working ? 'Your current details keep working' : 'Replace a detail in your application',
    body: working ? `Everyone on your account is told at once and can stop it. It takes effect after ${hold}, between orders.` : 'It is checked before anything settles through it.',
  };

  return (
    <>
      <main className={`${shell.main} ${shell.centred}`}>
        {/* Where this trader is paid now, as the Bank & wallets page draws a client's: the two ways money reaches it. */}
        {current.bank || current.wallet ? (
          <section className={`${shell.brandField} ${routes.routes}`} aria-label="Where you are paid now">
            <MarkArt className={routes.routesArt} hub={false} />
            <div className={routes.lane}>
              <div className={routes.laneHead}>
                <span className={routes.laneEyebrow}>When you sell USDT</span>
                {current.bank ? (
                  <span className={routes.laneState} data-ready="">
                    <CheckIcon />
                    {working ? 'In use' : 'In review'}
                  </span>
                ) : null}
              </div>
              <span className={routes.laneText}>
                <span className={routes.laneTitle}>Rupees to your bank</span>
                <span className={routes.laneDetail}>{current.bank ?? 'No bank account yet'}</span>
              </span>
              {bankMark ? (
                <span className={routes.laneMarks}>
                  <span className={routes.stack} aria-hidden="true">
                    <BankMark ifsc={bankMark.ifsc} name={bankMark.name} size={36} />
                  </span>
                  <span className={`${routes.rails} ${routes.laneRails}`}>
                    {bankMark.rails.map((r) => (
                      <RailMark key={r} rail={r} />
                    ))}
                  </span>
                </span>
              ) : null}
            </div>
            <div className={routes.lane}>
              <div className={routes.laneHead}>
                <span className={routes.laneEyebrow}>When you buy USDT</span>
                {current.wallet ? (
                  <span className={routes.laneState} data-ready="">
                    <CheckIcon />
                    {working ? 'In use' : 'In review'}
                  </span>
                ) : null}
              </div>
              <span className={routes.laneText}>
                <span className={routes.laneTitle}>USDT to your wallet</span>
                <span className={`${routes.laneDetail} ix-num`}>{current.wallet ?? 'No wallet yet'}</span>
              </span>
              <span className={routes.laneMarks}>
                <span className={routes.stack} aria-hidden="true">
                  <UsdtOnTron size={36} className={routes.laneToken} />
                </span>
                <span className={routes.laneRails}>
                  <span className={routes.chainChip}>
                    <TronMark size={14} />
                    TRC20
                  </span>
                </span>
              </span>
            </div>
          </section>
        ) : null}
        <form
          className={shell.surface}
          aria-label="New settlement details"
          data-robot-target="panel"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !busy) void submit();
          }}
        >
          <div className={shell.cardHead}>
            <h2 className={shell.cardTitle}>{working ? 'Change where you are paid' : 'Replace a detail'}</h2>
          </div>
          <div className={styles.choices}>
            <label className={styles.check}>
              <input type="checkbox" checked={changeBank} onChange={(e) => setChangeBank(e.target.checked)} />
              New bank account{current.bank ? ` (instead of ${current.bank})` : ''}
            </label>
            {changeBank ? <BankFields value={bank} onChange={setBank} /> : null}
            <label className={styles.check}>
              <input type="checkbox" checked={changeWallet} onChange={(e) => setChangeWallet(e.target.checked)} />
              New TRC20 wallet{current.wallet ? ` (instead of ${current.wallet})` : ''}
            </label>
            {changeWallet ? <WalletFields value={wallet} onChange={setWallet} /> : null}
            <label className={styles.check}>
              <input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} />
              {OWNERSHIP_TEXT}
            </label>
          </div>
          {working ? (
            <p className={shell.info}>
              <InfoIcon className={shell.infoIcon} />
              <span>
                For your safety it takes effect after {hold}: everyone on your account is told at once and any administrator can stop it. Until then orders keep settling through your
                current details{openOrders > 0 ? `, and the ${openOrders === 1 ? 'order' : `${openOrders} orders`} in progress finish with them` : ''}.
              </span>
            </p>
          ) : null}
          <div className={styles.navRow}>
            <Link className={shell.textAction} href="/traders">
              Cancel
            </Link>
            <button type="submit" className={shell.action} disabled={!ready || busy} aria-busy={busy || undefined}>
              {working ? 'Confirm and submit' : 'Submit for review'}
              <ArrowIcon className={shell.actionIcon} />
            </button>
          </div>
          {error ? (
            <p className={shell.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
        </form>
        {children}
      </main>
      <AssistantPanel state={assistant} size="compact" />
      {dialog}
    </>
  );
}
