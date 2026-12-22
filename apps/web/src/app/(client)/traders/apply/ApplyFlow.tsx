'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { TraderApplicationOptions } from '@inrp2p/traders';
import { shortenAddress } from '@inrp2p/ui/format';
import w from '../../../../components/window/window.module.css';
import { amountField } from '../../../../components/amount-field.ts';
import { useCommand } from '../../../../components/useCommand.tsx';
import { applyAsTraderAction } from '../../../../server/actions/traders.ts';
import { useAssistantState } from '../../_assistant/state.ts';
import type { AssistantState } from '../../_assistant/model.ts';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { Steps } from '../../_own/Steps.tsx';
import { Check, Field, Options, Segmented } from '../../_workspace/Field.tsx';
import { sentence, usdt } from '../_ui/format.ts';
import { levelAsk, startTermsOf } from '../_ui/levels.ts';
import {
  type BankDraft, type WalletDraft, BankFields, EMPTY_BANK, EMPTY_WALLET, OWNERSHIP_TEXT, WalletFields, bankComplete, bankPayload, walletComplete, walletPayload,
} from '../_ui/SettlementFields.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

type Provides = 'INR' | 'USDT' | 'BOTH';
type Experience = 'BINANCE' | 'BYBIT' | 'OTHER' | 'NONE';
type EntityType = 'INDIVIDUAL' | 'COMPANY';

const STEP_LABELS = ['About you', 'What you trade', 'Where you settle'];
const LAST = STEP_LABELS.length - 1;
/** What the sign says until a name is typed. */
const YOUR_NAME = 'Your name here';
const hasAmount = (v: string) => /[1-9]/.test(v);
const decimal = (v: string) => Number.parseFloat(v.replace(/,/g, '')) || 0;
const EXPERIENCE: readonly [Experience, string][] = [['BINANCE', 'Binance'], ['BYBIT', 'Bybit'], ['OTHER', 'Other'], ['NONE', 'No']];
const TELEGRAM = /^@?[A-Za-z0-9_]{5,32}$/;
const PHONE = /^\+?[0-9]{8,15}$/;
/** A UPI ID a person registers: `name@handle`, never one made from an account number (ADR 0029). */
const VPA = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9.-]{1,63}$/;

/** Which step asks for a field the server refused, so a refusal returns the applicant to where they can fix it. */
const FIELD_STEP: Record<string, number> = {
  fullName: 0, entityType: 0, telegram: 0, phone: 0, contact: 0, experience: 0, profileLink: 0,
  offers: 1, typicalInr: 1, dailyInr: 1, typicalUsdt: 1, dailyUsdt: 1,
  bank: 2, wallet: 2, bankAccountId: 2, walletId: 2, accountNumber: 2, ifsc: 2, holderName: 2, bankName: 2, rails: 2, walletLabel: 2, confirmOwnership: 2, vpa: 2, upiHolderName: 2,
};

/**
 * The trader application, at the applicant's own window (DECISIONS D-47): the shutter is down, and the name they type
 * lights up on its sign. Three short steps — who you are, what you trade, where you settle — then the review. The
 * Security Reserve is said with its amount on the last step and sent from the Traders screen right after. Nothing here decides anything — the answers go
 * to `trader.apply`, which creates a new applicant's client (without the Exchange), records the bank account and the
 * wallet as pending review, and puts the application in front of the desk. No rate is asked for: rates are set by
 * an approved trader on its own screen. The Security Reserve shown is the one the desk configured, or nothing.
 */
export function ApplyFlow({ options, initialProvides = null }: { options: TraderApplicationOptions; initialProvides?: Provides | null }) {
  const router = useRouter();
  const { run, busy, error, dialog } = useCommand();
  const [step, setStep] = useState(0);
  // ADR 0040: whether the programme asks for a reserve before a first deal, or lets a trader start without one.
  const start = startTermsOf(options.levels, options.reserveRequired);
  const profile = options.profile;
  const [fullName, setFullName] = useState(profile.fullName ?? '');
  const [entityType, setEntityType] = useState<EntityType | null>(profile.entityType);
  const [telegram, setTelegram] = useState(profile.telegram ?? '');
  const [phone, setPhone] = useState('');
  const [experience, setExperience] = useState<Experience | null>(null);
  const [profileLink, setProfileLink] = useState('');
  // Where the applicant said they came from on `inrp2p.com/traders`, when they did; a choice like any other.
  const [provides, setProvides] = useState<Provides | null>(initialProvides);
  const [typicalInr, setTypicalInr] = useState('');
  const [dailyInr, setDailyInr] = useState('');
  const [typicalUsdt, setTypicalUsdt] = useState('');
  const [dailyUsdt, setDailyUsdt] = useState('');
  // An existing client may settle through a bank account or wallet the desk already verified for it, or submit new ones.
  const usableWallets = options.wallets.filter((w) => w.usable);
  const [bankId, setBankId] = useState<string>(options.banks[0]?.id ?? 'NEW');
  const [walletId, setWalletId] = useState<string>(usableWallets[0]?.id ?? 'NEW');
  const [bank, setBank] = useState<BankDraft>(EMPTY_BANK);
  const [wallet, setWallet] = useState<WalletDraft>(EMPTY_WALLET);
  const [owned, setOwned] = useState(false);
  const [upi, setUpi] = useState('');

  const offersBuy = provides === 'INR' || provides === 'BOTH';
  const offersSell = provides === 'USDT' || provides === 'BOTH';
  const tg = telegram.trim().replace(/^https?:\/\/(www\.)?t\.me\//i, '');
  const ph = phone.replace(/[\s()-]/g, '');
  const contactOk = (tg !== '' || ph !== '') && (tg === '' || TELEGRAM.test(tg)) && (ph === '' || PHONE.test(ph));
  const newBank = bankId === 'NEW';
  const newWallet = walletId === 'NEW';
  const vpa = upi.trim().toLowerCase();
  const upiOk = vpa === '' || (VPA.test(vpa) && !vpa.endsWith('.npci'));
  const sideOk = (offers: boolean, typical: string, daily: string) => !offers || (hasAmount(typical) && hasAmount(daily) && decimal(daily) >= decimal(typical));
  const canNext = [
    (profile.nameFixed || fullName.trim() !== '') && entityType !== null && contactOk && experience !== null,
    provides !== null && sideOk(offersBuy, typicalInr, dailyInr) && sideOk(offersSell, typicalUsdt, dailyUsdt),
    (newBank ? bankComplete(bank) : true) && (newWallet ? walletComplete(wallet) : true) && owned && upiOk,
  ][step];
  const applicantName = profile.nameFixed ? (profile.fullName ?? '') : fullName.trim();
  const next = () => {
    // The account holder is usually the applicant: the name is carried over, to change if it is not.
    if (step === 1 && newBank && bank.holderName.trim() === '' && applicantName) setBank({ ...bank, holderName: applicantName });
    setStep(step + 1);
  };

  const submit = async () => {
    const out = await run('Submit trader application', (key) =>
      applyAsTraderAction(
        {
          ...(profile.nameFixed ? {} : { fullName: fullName.trim() }),
          ...(profile.typeFixed ? {} : { entityType }),
          telegram: tg === '' ? null : tg,
          phone: ph === '' ? null : ph,
          experience: experience!,
          profileLink: profileLink.trim() === '' ? null : profileLink.trim(),
          offersBuy,
          offersSell,
          typicalInr: offersBuy ? typicalInr : null,
          dailyInr: offersBuy ? dailyInr : null,
          typicalUsdt: offersSell ? typicalUsdt : null,
          dailyUsdt: offersSell ? dailyUsdt : null,
          ...(newBank ? { bank: bankPayload(bank) } : { bankAccountId: bankId }),
          ...(newWallet ? { wallet: walletPayload(wallet) } : { walletId }),
          ...(vpa ? { upi: { vpa } } : {}),
          confirmOwnership: owned,
        },
        key,
      ),
    );
    if (out.ok) {
      router.push('/traders');
      return;
    }
    const field = typeof out.details?.field === 'string' ? FIELD_STEP[out.details.field] : undefined;
    if (field !== undefined) setStep(field);
  };

  const assistant: AssistantState = {
    mood: step === LAST ? 'focused' : 'ready',
    label: `Step ${step + 1} of ${STEP_LABELS.length}`,
    title: STEP_LABELS[step]!,
    body: [
      'Who you are, and how INRP2P can reach you about your application.',
      'Buy USDT, sell it, or both, and roughly how much. Exact amounts and prices come after approval.',
      start.noReserve
        ? 'Your own bank account and TRC20 wallet. No deposit to start: you are approved as soon as they check out.'
        : 'Your own bank account and TRC20 wallet. Then send the Security Reserve from that wallet, and start the moment you are approved.',
    ][step]!,
  };

  // The step reaches the robot in the bar; the wall over the form says it on the page.
  useAssistantState(assistant);

  // A new part of the form starts at its top.
  const form = useRef<HTMLFormElement>(null);
  const seen = useRef(step);
  useEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    form.current?.scrollIntoView({ block: 'start' });
  }, [step]);

  return (
    <>
      <OwnFront
        title="Apply to trade"
        name={applicantName || YOUR_NAME}
        deskNo={null}
        frame="blue"
        shut
        slim
        says={applicantName ? 'This is your window' : 'Your name goes on the sign'}
        sub={assistant.body}
        rail={<Steps labels={STEP_LABELS} now={step} />}
      />
      <main className={shell.main}>
        <form
          ref={form}
          className={shell.card}
          aria-label="Trader application"
          onSubmit={(e) => {
            e.preventDefault();
            if (step < LAST) {
              if (canNext) next();
            } else if (canNext) void submit();
          }}
        >
          <h2 className={shell.cardTitle}>{['About you', 'What do you trade?', 'Where are you paid?'][step]}</h2>

          {step === 0 ? (
            <div className={t.form}>
              {profile.nameFixed ? (
                <dl className={w.fields}>
                  <div className={w.field}>
                    <dt>Applying as</dt>
                    <dd>{profile.fullName}</dd>
                  </div>
                  <div className={w.field}>
                    <dt>Signed in as</dt>
                    <dd>{profile.email}</dd>
                  </div>
                </dl>
              ) : (
                <Field label={`Full name${entityType === 'COMPANY' ? ' of the company' : ''}`} autoComplete="name" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              )}
              <Segmented<EntityType | ''>
                legend="You are"
                value={entityType ?? ''}
                onChange={(v) => {
                  if (v && !profile.typeFixed) setEntityType(v);
                }}
                options={[
                  { value: 'INDIVIDUAL', label: 'Individual' },
                  { value: 'COMPANY', label: 'Company' },
                ]}
              />
              <div className={t.pair}>
                <Field label="Telegram" autoComplete="off" spellCheck={false} placeholder="@username" maxLength={64} value={telegram} onChange={(e) => setTelegram(e.target.value)} />
                <Field label="Phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="+91" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <p className={t.under}>At least one, so the desk can reach you.</p>
              <Segmented<Experience | ''> legend="Do you trade P2P already?" value={experience ?? ''} onChange={(v) => (v ? setExperience(v) : undefined)} options={EXPERIENCE.map(([value, label]) => ({ value, label }))} />
              <Field label="Merchant or profile link (optional)" type="url" inputMode="url" autoComplete="url" spellCheck={false} maxLength={300} value={profileLink} onChange={(e) => setProfileLink(e.target.value)} />
            </div>
          ) : null}

          {step === 1 ? (
            <div className={t.form}>
              <Options<Provides>
                legend="What do you trade?"
                hideLegend
                value={provides}
                onChange={setProvides}
                options={[
                  { value: 'INR', label: 'Buy USDT', detail: 'You have INR and buy USDT.' },
                  { value: 'USDT', label: 'Sell USDT', detail: 'You have USDT and sell it for INR.' },
                  { value: 'BOTH', label: 'Both', detail: 'You buy and sell.' },
                ]}
              />
              {offersBuy ? (
                <div className={t.pair}>
                  <Field label="Typical order, INR" adornment="₹" {...amountField('INR', typicalInr, setTypicalInr)} />
                  <Field label="INR you can provide in a day" adornment="₹" {...amountField('INR', dailyInr, setDailyInr)} />
                </div>
              ) : null}
              {offersSell ? (
                <div className={t.pair}>
                  <Field label="Typical order, USDT" adornment="USDT" {...amountField('USDT', typicalUsdt, setTypicalUsdt)} />
                  <Field label="USDT you can provide in a day" adornment="USDT" {...amountField('USDT', dailyUsdt, setDailyUsdt)} />
                </div>
              ) : null}
              {provides ? <p className={t.under}>Roughly is enough. Exact amounts and prices come after approval.</p> : null}
            </div>
          ) : null}

          {step === 2 ? (
            <div className={t.form}>
              <p className={t.under}>Your own accounts, or your company’s. Each one is checked before anything is paid through it.</p>

              <h3 className={t.sub}>Bank account</h3>
              {options.banks.length > 0 ? (
                <Options
                  legend="Bank account"
                  hideLegend
                  value={bankId}
                  onChange={setBankId}
                  options={[...options.banks.map((b) => ({ value: b.id, label: b.label, detail: `${b.holder} · verified` })), { value: 'NEW', label: 'Another bank account' }]}
                />
              ) : null}
              {newBank ? <BankFields value={bank} onChange={setBank} /> : null}

              <h3 className={t.sub}>UPI ID (optional)</h3>
              <Field
                label="The UPI ID buyers pay you to"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="email"
                placeholder="name@okhdfcbank"
                maxLength={120}
                value={upi}
                onChange={(e) => setUpi(e.target.value.replace(/\s+/g, ''))}
                valid={vpa !== '' && upiOk}
                error={upiOk ? null : 'A UPI ID looks like name@bank: your own, not one made from an account number.'}
                hint="A buyer’s UPI app shows them the name it is registered under, so it must be yours. Up to ₹25,000 a payment until your first deal to it is confirmed."
              />

              <h3 className={t.sub}>TRC20 wallet</h3>
              {usableWallets.length > 0 ? (
                <Options
                  legend="TRC20 wallet"
                  hideLegend
                  value={walletId}
                  onChange={setWalletId}
                  options={[...usableWallets.map((v) => ({ value: v.id, label: `TRC20 · ${shortenAddress(v.address)}`, detail: `${v.label} · verified`, title: v.address })), { value: 'NEW', label: 'Another wallet' }]}
                />
              ) : null}
              {newWallet ? <WalletFields value={wallet} onChange={setWallet} /> : null}

              <Check checked={owned} onChange={setOwned}>
                {OWNERSHIP_TEXT}
              </Check>
            </div>
          ) : null}

          <div className={t.keys} data-pair="">
            {step > 0 ? (
              <button type="button" className={w.key} data-tone="paper" disabled={busy} onClick={() => setStep(step - 1)}>
                Back
              </button>
            ) : (
              <Link className={w.key} data-tone="paper" href="/traders">
                Cancel
              </Link>
            )}
            <button type="submit" className={w.key} disabled={!canNext || busy} aria-busy={busy || undefined}>
              {step < LAST ? 'Continue' : 'Submit application'}
            </button>
          </div>
          {error ? (
            <p className={shell.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
        </form>
      </main>
      <aside className={shell.aside} data-last={step === LAST || undefined} aria-label="What happens next">
        {start.noReserve ? (
          <section className={shell.card}>
            <h2 className={shell.cardTitle}>No deposit to start</h2>
            <p className={t.figure}>Deals up to {usdt(start.startDeal!)}</p>
            <p className={t.under}>
              That is one deal, from your first.{start.next ? ` After ${levelAsk(start.next.deals, start.next.days)} it is ${usdt(start.next.deal)}.` : ''} The USDT of every deal waits
              in its own escrow, so nothing is asked of you up front.
            </p>
          </section>
        ) : (
          <section className={shell.card}>
            <h2 className={shell.cardTitle}>Next: your Security Reserve</h2>
            <p className={t.figure}>{options.reserveRequired ? usdt(options.reserveRequired) : 'Set at review'}</p>
            <p className={t.under}>
              Send it from your wallet as soon as you have applied: it proves the wallet is yours, so you can start the moment you are approved. It stays yours. It is not spent on
              deals, and it is released when you stop and your orders are finished.
            </p>
          </section>
        )}
      </aside>
      {dialog}
    </>
  );
}
