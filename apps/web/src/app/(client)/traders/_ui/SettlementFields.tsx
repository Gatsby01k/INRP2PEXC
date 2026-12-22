'use client';

import { bankNameOfIfsc } from '@inrp2p/kernel';
import { Chips, Field } from '../../_workspace/Field.tsx';
import t from '../../_own/papers.module.css';

export type Rail = 'UPI' | 'IMPS' | 'NEFT' | 'RTGS';
export const RAILS: readonly Rail[] = ['UPI', 'IMPS', 'NEFT', 'RTGS'];

export interface BankDraft {
  readonly holderName: string;
  readonly bankName: string;
  readonly accountNumber: string;
  readonly ifsc: string;
  readonly rails: readonly Rail[];
}

export interface WalletDraft {
  readonly address: string;
  readonly label: string;
}

export const EMPTY_BANK: BankDraft = { holderName: '', bankName: '', accountNumber: '', ifsc: '', rails: RAILS };
export const EMPTY_WALLET: WalletDraft = { address: '', label: '' };

const ACCOUNT = /^[0-9]{9,18}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const TRON = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

/** Shape checks only, so the form can say what is missing; the server validates everything again. */
export const bankComplete = (b: BankDraft) =>
  b.holderName.trim() !== '' && b.bankName.trim() !== '' && ACCOUNT.test(b.accountNumber.replace(/\s+/g, '')) && IFSC.test(b.ifsc.trim().toUpperCase()) && b.rails.length > 0;
export const walletComplete = (w: WalletDraft) => TRON.test(w.address.trim());

export const bankPayload = (b: BankDraft) => ({ holderName: b.holderName.trim(), bankName: b.bankName.trim(), accountNumber: b.accountNumber.replace(/\s+/g, ''), ifsc: b.ifsc.trim().toUpperCase(), rails: [...b.rails] });
export const walletPayload = (w: WalletDraft) => ({ address: w.address.trim(), label: w.label.trim() === '' ? null : w.label.trim() });

/** A bank account in the trader's own name or its company's: exactly what the desk needs to verify it, and no more. */
export function BankFields({ value, onChange }: { value: BankDraft; onChange: (next: BankDraft) => void }) {
  const set = (patch: Partial<BankDraft>) => onChange({ ...value, ...patch });
  const named = bankNameOfIfsc(value.ifsc);
  return (
    <div className={t.form}>
      <Field label="Account holder" autoComplete="name" spellCheck={false} maxLength={140} value={value.holderName} onChange={(e) => set({ holderName: e.target.value })} />
      <div className={t.pair} data-long="">
        <Field
          label="Account number"
          inputMode="numeric"
          autoComplete="off"
          maxLength={24}
          value={value.accountNumber}
          valid={ACCOUNT.test(value.accountNumber.replace(/\s+/g, ''))}
          onChange={(e) => set({ accountNumber: e.target.value.replace(/[^0-9 ]/g, '') })}
        />
        <Field
          label="IFSC"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={11}
          hint="Like HDFC0001234"
          value={value.ifsc}
          valid={IFSC.test(value.ifsc)}
          onChange={(e) => {
            const ifsc = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
            // The bank follows its code, unless the trader typed its own name for it.
            const next = bankNameOfIfsc(ifsc);
            const ownName = value.bankName.trim() !== '' && value.bankName !== named;
            set({ ifsc, ...(next && !ownName ? { bankName: next } : {}) });
          }}
        />
      </div>
      <Field
        label="Bank name"
        autoComplete="off"
        maxLength={140}
        value={value.bankName}
        onChange={(e) => set({ bankName: e.target.value })}
        {...(named && value.bankName === named ? { hint: 'From the IFSC. Change it if it is not right.' } : {})}
      />
      <Chips
        legend="How you are paid to this account"
        options={RAILS}
        value={value.rails}
        onChange={(rails) => set({ rails })}
        hint={value.rails.includes('UPI') ? 'UPI is paid to your own UPI ID, up to ₹1,00,000 a payment.' : 'Without UPI, buyers pay you by bank transfer only.'}
      />
    </div>
  );
}

/** A TRC20 wallet the trader controls: USDT leaves from it and comes back to it. */
export function WalletFields({ value, onChange }: { value: WalletDraft; onChange: (next: WalletDraft) => void }) {
  const set = (patch: Partial<WalletDraft>) => onChange({ ...value, ...patch });
  return (
    <div className={t.form}>
      <Field
        label="TRC20 wallet address"
        autoComplete="off"
        spellCheck={false}
        maxLength={34}
        hint="Starts with T. It sends and receives your USDT."
        value={value.address}
        valid={TRON.test(value.address)}
        onChange={(e) => set({ address: e.target.value.trim() })}
      />
      <Field label="Wallet label (optional)" autoComplete="off" maxLength={80} placeholder="Trader wallet" value={value.label} onChange={(e) => set({ label: e.target.value })} />
    </div>
  );
}

export const OWNERSHIP_TEXT = 'I confirm this bank account and wallet belong to me or my company.';
