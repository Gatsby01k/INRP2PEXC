'use client';

import { type ComponentProps, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ClientBankAccount, ClientWallet } from '@inrp2p/portal';
import w from '../../../../components/window/window.module.css';
import { useCommand } from '../../../../components/useCommand.tsx';
import { BANK_WORDS } from '../../../../content/window/bank.ts';
import { proposeSettlementChangeAction } from '../../../../server/actions/traders.ts';
import { UpiIds } from '../../destinations/UpiIds.tsx';
import { Leaf, List, NoneYet, Wallet } from '../../destinations/parts.tsx';
import { Check } from '../../_workspace/Field.tsx';
import { InfoIcon } from '../../_workspace/icons.tsx';
import { sentence } from '../_ui/format.ts';
import {
  type BankDraft, type WalletDraft, BankFields, EMPTY_BANK, EMPTY_WALLET, OWNERSHIP_TEXT, WalletFields, bankComplete, bankPayload, walletComplete, walletPayload,
} from '../_ui/SettlementFields.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * Where a trader is paid, printed as Bank and wallet prints it, and beside it the form behind "a new bank account or
 * wallet" (`trader.propose_settlement_change`). It is changed only by someone who confirms it is them now (ADR 0026: a
 * factor other than the sign-in — the command asks, and `useCommand` offers the factors in place). Once approved, the new
 * details wait out the programme's hold (ADR 0024), every member is told, and the current details keep settling every
 * order until then.
 */
export function SettlementScreen({
  working,
  bank: registeredBank,
  wallet: registeredWallet,
  labels,
  openOrders,
  holdHours,
  upi,
}: {
  working: boolean;
  bank: ClientBankAccount | null;
  wallet: ClientWallet | null;
  /** The details as the application named them, for when they are not among the client's own yet. */
  labels: { bank: string | null; wallet: string | null };
  openOrders: number;
  holdHours: number;
  upi: ComponentProps<typeof UpiIds>;
}) {
  const router = useRouter();
  const { run, busy, error, dialog } = useCommand();
  const [changeBank, setChangeBank] = useState(false);
  const [changeWallet, setChangeWallet] = useState(false);
  const [bank, setBank] = useState<BankDraft>(EMPTY_BANK);
  const [wallet, setWallet] = useState<WalletDraft>(EMPTY_WALLET);
  const [owned, setOwned] = useState(false);
  const changing = changeBank || changeWallet;
  const ready = changing && (!changeBank || bankComplete(bank)) && (!changeWallet || walletComplete(wallet)) && owned;
  const words = BANK_WORDS.en;
  const hold = holdHours === 1 ? '1 hour' : `${holdHours} hours`;

  const submit = async () => {
    const out = await run('Submit new settlement details', (key) =>
      proposeSettlementChangeAction({ ...(changeBank ? { bank: bankPayload(bank) } : {}), ...(changeWallet ? { wallet: walletPayload(wallet) } : {}), confirmOwnership: owned }, key),
    );
    if (out.ok) router.push('/traders');
  };

  return (
    <>
      <main className={shell.main}>
        <div className={`${shell.card} ${t.lists}`}>
          <List id="paid-bank" title="Rupees come here" about="When you sell USDT, buyers pay this account.">
            {registeredBank ? <Leaf bank={registeredBank} words={words} onArchive={undefined} /> : <NoneYet>{labels.bank ?? 'No bank account yet'}</NoneYet>}
          </List>
          <UpiIds {...upi} />
          <List id="paid-wallet" title="USDT comes here" about="When you buy USDT, and what you sell leaves from it.">
            {registeredWallet ? <Wallet wallet={registeredWallet} words={words} onArchive={undefined} /> : <NoneYet>{labels.wallet ?? 'No wallet yet'}</NoneYet>}
          </List>
        </div>
      </main>
      <aside className={shell.aside} data-form="" aria-label="Change where you are paid">
        <form
          className={shell.card}
          aria-label="New settlement details"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !busy) void submit();
          }}
        >
          <h2 className={shell.cardTitle}>{working ? 'Change where you are paid' : 'Replace a detail'}</h2>
          <div>
            <Check checked={changeBank} onChange={setChangeBank}>
              New bank account
            </Check>
            {changeBank ? <BankFields value={bank} onChange={setBank} /> : null}
            <Check checked={changeWallet} onChange={setChangeWallet}>
              New TRC20 wallet
            </Check>
            {changeWallet ? <WalletFields value={wallet} onChange={setWallet} /> : null}
            {changing ? (
              <Check checked={owned} onChange={setOwned}>
                {OWNERSHIP_TEXT}
              </Check>
            ) : null}
          </div>
          <p className={shell.info}>
            <InfoIcon className={shell.infoIcon} />
            <span>
              {working
                ? `It takes effect in ${hold}. Everyone on your account is told at once, and any administrator can stop it. Until then your current details are used${
                    openOrders > 0 ? `, and the ${openOrders === 1 ? 'order' : `${openOrders} orders`} in progress finish with them` : ''
                  }.`
                : 'It is checked before anything settles through it.'}
            </span>
          </p>
          <div className={t.keys} data-pair="">
            <Link className={w.key} data-tone="paper" data-size="md" href="/traders">
              Cancel
            </Link>
            <button type="submit" className={w.key} data-size="md" disabled={!ready || busy} aria-busy={busy || undefined}>
              {working ? 'Confirm and submit' : 'Submit for review'}
            </button>
          </div>
          {error ? (
            <p className={shell.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
        </form>
      </aside>
      {dialog}
    </>
  );
}
