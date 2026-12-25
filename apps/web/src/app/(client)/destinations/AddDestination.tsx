'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArcLoader } from '@inrp2p/ui';
import { ConfirmPanel } from '../../../components/Confirm.tsx';
import { type ConfirmFactor, type ConfirmPurpose, confirmFactorsOf } from '../../../components/confirm-factors.ts';
import { newIntentKey } from '../../../components/useCommand.tsx';
import type { Protection } from '../../../server/client.ts';
import { addBankAccountAction, addWalletAction } from '../../../server/actions/client.ts';
import { ADD_WORDS } from '../../../content/window/add-destination.ts';
import { BANK_WORDS } from '../../../content/window/bank.ts';
import { say } from '../../../i18n/lang.ts';
import { BankMark, UsdtOnTron } from '../../../components/PayMarks.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { Field, Segmented } from '../_workspace/Field.tsx';
import { ArrowIcon, BackIcon, LockIcon, PasteIcon } from '../_workspace/icons.tsx';
import { SecondFactor } from '../_workspace/SecondFactor.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { SuccessMark } from '../_workspace/SuccessMark.tsx';
import { thisPage } from '../_workspace/telegram-link.ts';
import { ACCOUNT_PATTERN, IFSC_PATTERN, TRON_SHAPE, bankForIfsc, groupAddress, isTronAddress, normalizeAccount, normalizeIfsc } from './checks.ts';
import shell from '../shell.module.css';
import styles from './add.module.css';

export type DestinationKind = 'bank' | 'wallet';
type Stage = 'secure' | 'details' | 'review' | 'confirm' | 'done';
type Purpose = 'DESTINATION' | 'SOURCE' | 'BOTH';

type Failure = { readonly ok: false; readonly code: string; readonly message: string; readonly stepUp?: true; readonly details?: Record<string, unknown> };
type Outcome = { readonly ok: true; readonly result: unknown } | Failure;

const PURPOSES: readonly Purpose[] = ['DESTINATION', 'SOURCE', 'BOTH'];

/**
 * Adding where the client is paid — a bank account for the INR of what they sell, or a TRC20 wallet for the USDT they
 * buy — as one guided task in a sheet, from wherever they were:
 *
 * 1. if nothing but the factor they signed in with could confirm it, they add a second one first — their Telegram, or an
 *    authenticator (ADR 0026) — unless this is their first bank account or first wallet, which a sign-in or code in the
 *    last ten minutes confirms (D-20): a client who came through a desk sets up where it is paid without either;
 * 2. the details, checked field by field as they are typed — an IFSC names its bank, an account number is typed
 *    twice, a wallet address has its checksum checked before anything is sent;
 * 3. a review of exactly what will be saved, drawn the way it will appear;
 * 4. the change itself, with a code from Telegram, the email or the authenticator — whichever the server names for this
 *    session — asked for here, in the sheet, and the same intent key, so a retry can never add the account twice;
 * 5. done: what is ready now, and the obvious next step.
 *
 * The server checks everything again and decides (`client_bank.add`, `client_wallet.add`: CLIENT_ADMIN, confirmed by a
 * factor other than the sign-in, or for a first one a recent sign-in or code).
 */
export function AddDestination({
  open,
  kind,
  onClose,
  protection,
  email,
  holderName,
  onAdded,
  next,
  firstOfKind,
  returnTo,
}: {
  open: boolean;
  kind: DestinationKind;
  onClose: () => void;
  protection: Protection;
  email: string;
  holderName: string;
  onAdded?: (kind: DestinationKind) => void;
  /** Where "done" leads: back to the page (the default), or on to Sell and buy. */
  next?: 'stay' | 'exchange' | 'deal';
  /** The client has no bank account (or no wallet) yet: an email sign-in confirms this one (D-20). */
  firstOfKind?: boolean;
  /** Where Telegram brings the person back to, when the sheet sends them there: this page as it stands, unless told. */
  returnTo?: string | undefined;
}) {
  const [session, setSession] = useState(0);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (open) setSession((s) => s + 1);
  }, [open]);
  const lang = useLang();
  const x = ADD_WORDS[lang][kind];
  return (
    <Sheet open={open} onClose={onClose} locked={locked} eyebrow={BANK_WORDS[lang].title} title={x.title} description={x.about}>
      <Flow
        key={session}
        kind={kind}
        protection={protection}
        email={email}
        holderName={holderName}
        onClose={onClose}
        onLocked={setLocked}
        next={next ?? 'stay'}
        firstOfKind={firstOfKind ?? false}
        returnTo={returnTo}
        {...(onAdded ? { onAdded } : {})}
      />
    </Sheet>
  );
}

function Flow({
  kind,
  protection,
  email,
  holderName,
  onClose,
  onLocked,
  onAdded,
  next,
  firstOfKind,
  returnTo,
}: {
  kind: DestinationKind;
  protection: Protection;
  email: string;
  holderName: string;
  onClose: () => void;
  onLocked: (locked: boolean) => void;
  onAdded?: (kind: DestinationKind) => void;
  next: 'stay' | 'exchange' | 'deal';
  firstOfKind: boolean;
  returnTo: string | undefined;
}) {
  const router = useRouter();
  const x = ADD_WORDS[useLang()];
  const bank = kind === 'bank';
  const secureFirst = !protection.canConfirm && !firstOfKind;
  const [stage, setStage] = useState<Stage>(secureFirst ? 'secure' : 'details');
  /** What the server said would confirm this change: the factors to offer, and what it is for. */
  const [confirmWith, setConfirmWith] = useState<{ factors: ConfirmFactor[]; purpose: ConfirmPurpose }>({ factors: ['EMAIL'], purpose: 'DESTINATION' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const intent = useRef<string | null>(null);

  // ——— Bank details ———
  const [holder, setHolder] = useState(holderName);
  const [ifsc, setIfsc] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankNameTouched, setBankNameTouched] = useState(false);
  const [account, setAccount] = useState('');
  const [confirmAccount, setConfirmAccount] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverField, setServerField] = useState<{ field: string; message: string } | null>(null);

  // ——— Wallet details ———
  const [address, setAddress] = useState('');
  const [addressOk, setAddressOk] = useState<boolean | null>(null);
  const [label, setLabel] = useState('');
  const [purpose, setPurpose] = useState<Purpose>('DESTINATION');

  useEffect(() => onLocked(busy), [busy, onLocked]);

  // An IFSC names its bank; the name is filled in for the client until they change it themselves.
  const detected = IFSC_PATTERN.test(ifsc) ? bankForIfsc(ifsc) : null;
  useEffect(() => {
    if (!bankNameTouched) setBankName(detected ?? '');
  }, [detected, bankNameTouched]);

  // A wallet address is checked as it is typed: its shape at once, its checksum as soon as it has one.
  useEffect(() => {
    let live = true;
    if (!TRON_SHAPE.test(address)) {
      setAddressOk(address.length >= 34 ? false : null);
      return;
    }
    void isTronAddress(address).then((ok) => {
      if (live) setAddressOk(ok);
    });
    return () => {
      live = false;
    };
  }, [address]);

  const fieldError = (name: string): string | null => {
    if (serverField?.field === name) return serverField.message;
    if (!touched[name]) return null;
    switch (name) {
      case 'holder':
        return holder.trim() === '' ? x.wrong.holder : null;
      case 'ifsc':
        return ifsc === '' ? x.wrong.ifscNone : IFSC_PATTERN.test(ifsc) ? null : x.wrong.ifsc;
      case 'bankName':
        return bankName.trim() === '' ? x.wrong.bank : null;
      case 'account':
        return account === '' ? x.wrong.accountNone : ACCOUNT_PATTERN.test(account) ? null : x.wrong.account;
      case 'confirm':
        return confirmAccount === '' ? x.wrong.againNone : confirmAccount === account ? null : x.wrong.again;
      case 'address':
        return address === '' ? x.wrong.addressNone : addressOk === false ? x.wrong.address : null;
      case 'label':
        return label.trim() === '' ? x.wrong.name : null;
      default:
        return null;
    }
  };

  const bankValid =
    holder.trim() !== '' && IFSC_PATTERN.test(ifsc) && bankName.trim() !== '' && ACCOUNT_PATTERN.test(account) && confirmAccount === account;
  const walletValid = addressOk === true && label.trim() !== '';

  const toReview = () => {
    setTouched(bank ? { holder: true, ifsc: true, bankName: true, account: true, confirm: true } : { address: true, label: true });
    setServerField(null);
    if (bank ? bankValid : walletValid) {
      intent.current = null;
      setError(null);
      setStage('review');
    }
  };

  const send = (key: string): Promise<Outcome> =>
    bank
      ? addBankAccountAction({ holderName: holder.trim(), bankName: bankName.trim(), ifsc, accountNumber: account }, key)
      : addWalletAction({ address, purpose, label: label.trim() }, key);

  const settle = (out: Outcome) => {
    if (out.ok) {
      setStage('done');
      router.refresh();
      onAdded?.(kind);
      return;
    }
    const factors = confirmFactorsOf(out.details);
    if (out.stepUp && factors && factors.length > 0) {
      setConfirmWith({ factors, purpose: 'DESTINATION' });
      setStage('confirm');
      return;
    }
    if (out.code === 'MFA_ENROLLMENT_REQUIRED') {
      setStage('secure');
      return;
    }
    if (out.code === 'DUPLICATE_DESTINATION') {
      setError(bank ? x.wrong.bankTwice : x.wrong.walletTwice);
      setStage('review');
      return;
    }
    const field = typeof out.details?.field === 'string' ? out.details.field : null;
    if (out.code === 'INVALID_ADDRESS' || field) {
      const name = out.code === 'INVALID_ADDRESS' ? 'address' : field === 'accountNumber' ? 'account' : field === 'ifsc' ? 'ifsc' : (field ?? '');
      setServerField({ field: name, message: out.code === 'INVALID_ADDRESS' ? x.wrong.address : out.message });
      setStage('details');
      return;
    }
    setError(out.message || x.wrong.failed);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    intent.current ??= newIntentKey();
    try {
      settle(await send(intent.current));
    } catch {
      setError(x.wrong.dropped);
    } finally {
      setBusy(false);
    }
  };

  /** A code was accepted: the same intent again. What the panel should say if it still did not go. */
  const confirmed = async (): Promise<string | null> => {
    try {
      const out = await send(intent.current ?? newIntentKey());
      if (!out.ok && out.stepUp) return x.wrong.other;
      settle(out);
      return out.ok ? null : out.message || x.wrong.failed;
    } catch {
      return x.wrong.dropped;
    }
  };

  const steps = secureFirst ? [x.steps.security, x.steps.details, x.steps.review] : [x.steps.details, x.steps.review];
  const at = stage === 'secure' ? 0 : stage === 'details' ? steps.length - 2 : steps.length - 1;

  if (stage === 'done') {
    return (
      <div className={styles.done}>
        <SuccessMark />
        <h3 className={styles.doneTitle}>{say(x.added, { name: bank ? `${bankName} •••• ${account.slice(-4)}` : label.trim() })}</h3>
        <p className={styles.doneText}>
          {bank ? x.bank.now : purpose === 'SOURCE' ? x.wallet.nowSource : x.wallet.now}
        </p>
        <div className={styles.doneActions}>
          {next === 'exchange' || next === 'deal' ? (
            <button type="button" className={`${shell.action} ${shell.wide}`} onClick={onClose} data-autofocus="">
              {next === 'deal' ? x.toDeal : x.toRequest}
              <ArrowIcon className={shell.actionIcon} />
            </button>
          ) : purpose === 'SOURCE' && !bank ? (
            <button type="button" className={`${shell.action} ${shell.wide}`} data-tone="ink" onClick={onClose} data-autofocus="">
              {x.done}
            </button>
          ) : (
            <>
              <Link className={`${shell.action} ${shell.wide}`} href="/exchange" onClick={onClose} data-autofocus="">
                {bank ? x.bank.next : x.wallet.next}
                <ArrowIcon className={shell.actionIcon} />
              </Link>
              <button type="button" className={styles.back} onClick={onClose}>
                {x.done}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.flow}>
      <ol className={styles.progress} aria-label={x.steps.label}>
        {steps.map((s, i) => (
          <li key={s} data-state={i < at ? 'done' : i === at ? 'current' : 'next'} {...(i === at ? { 'aria-current': 'step' as const } : {})}>
            <span>{s}</span>
          </li>
        ))}
      </ol>

      {stage === 'secure' ? (
        <SecondFactor
          protection={protection}
          email={email}
          returnTo={returnTo ?? (typeof window === 'undefined' ? '/destinations' : thisPage())}
          embedded
          onDone={() => {
            router.refresh();
            setStage('details');
          }}
        />
      ) : null}

      {stage === 'details' && bank ? (
        <form
          className={styles.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            toReview();
          }}
        >
          <Field
            label={x.field.holder}
            value={holder}
            autoComplete="name"
            maxLength={140}
            hint={x.field.holderHint}
            error={fieldError('holder')}
            onChange={(e) => setHolder(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, holder: true }))}
          />
          <Field
            label={x.field.ifsc}
            value={ifsc}
            mono
            data-autofocus=""
            autoComplete="off"
            spellCheck={false}
            placeholder="HDFC0001234"
            maxLength={11}
            valid={IFSC_PATTERN.test(ifsc)}
            hint={detected ? say(x.field.branch, { bank: detected, branch: ifsc.slice(5) }) : x.field.ifscHint}
            error={fieldError('ifsc')}
            onChange={(e) => {
              setIfsc(normalizeIfsc(e.target.value));
              if (serverField?.field === 'ifsc') setServerField(null);
            }}
            onBlur={() => setTouched((t) => ({ ...t, ifsc: true }))}
          />
          <Field
            label={x.field.bank}
            value={bankName}
            autoComplete="off"
            maxLength={140}
            placeholder={IFSC_PATTERN.test(ifsc) ? x.field.bankType : x.field.bankHint}
            {...(detected && !bankNameTouched ? { hint: x.field.bankFrom } : {})}
            error={fieldError('bankName')}
            onChange={(e) => {
              setBankNameTouched(true);
              setBankName(e.target.value);
            }}
            onBlur={() => setTouched((t) => ({ ...t, bankName: true }))}
          />
          <div className={styles.pair} data-long="">
            <Field
              label={x.field.account}
              value={account}
              mono
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              valid={ACCOUNT_PATTERN.test(account)}
              error={fieldError('account')}
              onChange={(e) => {
                setAccount(normalizeAccount(e.target.value));
                if (serverField?.field === 'account') setServerField(null);
              }}
              onBlur={() => setTouched((t) => ({ ...t, account: true }))}
            />
            <Field
              label={x.field.again}
              value={confirmAccount}
              mono
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              valid={confirmAccount !== '' && confirmAccount === account && ACCOUNT_PATTERN.test(account)}
              error={fieldError('confirm')}
              onChange={(e) => setConfirmAccount(normalizeAccount(e.target.value))}
              onBlur={() => setTouched((t) => ({ ...t, confirm: true }))}
            />
          </div>
          <p className={styles.privacy}>
            <LockIcon className={styles.privacyIcon} />
            {x.sealed}
          </p>
          <button type="submit" className={`${shell.action} ${shell.wide}`}>
            {x.review}
          </button>
        </form>
      ) : null}

      {stage === 'details' && !bank ? (
        <form
          className={styles.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            toReview();
          }}
        >
          <Field
            label={x.field.address}
            value={address}
            mono
            data-autofocus=""
            autoComplete="off"
            spellCheck={false}
            placeholder="T…"
            maxLength={34}
            valid={addressOk === true}
            hint={addressOk === true ? x.field.addressOk : x.field.addressHint}
            error={fieldError('address')}
            onChange={(e) => {
              setAddress(e.target.value.replace(/\s+/g, ''));
              if (serverField?.field === 'address') setServerField(null);
            }}
            onBlur={() => setTouched((t) => ({ ...t, address: true }))}
            action={
              <button
                type="button"
                className={styles.paste}
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    setAddress(text.trim().replace(/\s+/g, '').slice(0, 34));
                    setTouched((t) => ({ ...t, address: true }));
                  } catch {
                    // The browser kept the clipboard to itself; the field still takes a paste.
                  }
                }}
              >
                <PasteIcon />
                {x.field.paste}
              </button>
            }
          />
          {addressOk === true ? (
            <div className={styles.addressCheck} aria-label={x.field.addressCheck}>
              {groupAddress(address).map((g, i) => (
                <span key={i}>{g}</span>
              ))}
            </div>
          ) : null}
          <Field
            label={x.field.name}
            value={label}
            autoComplete="off"
            maxLength={80}
            placeholder={x.field.nameLike}
            hint={x.field.nameHint}
            error={fieldError('label')}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, label: true }))}
          />
          <Segmented legend={x.field.usedTo} value={purpose} options={PURPOSES.map((p) => ({ value: p, label: x.purpose[p][0], detail: x.purpose[p][1] }))} onChange={setPurpose} />
          <button type="submit" className={`${shell.action} ${shell.wide}`}>
            {x.review}
          </button>
        </form>
      ) : null}

      {stage === 'review' || stage === 'confirm' ? (
        <div className={styles.form}>
          <div className={styles.preview} aria-label={x.saved}>
            {bank ? <BankMark ifsc={ifsc} name={bankName} size={46} /> : <UsdtOnTron size={46} />}
            <span className={styles.previewText}>
              {bank ? (
                <>
                  <span className={styles.previewName}>
                    {bankName} <span className="ix-num">•••• {account.slice(-4)}</span>
                  </span>
                  <span className={styles.previewMeta}>
                    {holder.trim()} · {ifsc}
                  </span>
                  <span className={styles.previewMeta}>{x.rails}</span>
                </>
              ) : (
                <>
                  <span className={styles.previewName}>{label.trim()}</span>
                  <span className={`${styles.previewAddress} ix-num`}>{address}</span>
                  <span className={styles.previewMeta}>TRC20 · {x.purpose[purpose][2]}</span>
                </>
              )}
            </span>
          </div>

          {stage === 'review' ? (
            <>
              <ul className={styles.facts}>
                <li>{bank ? x.factsBank : x.factsWallet}</li>
                <li>{x.factsTold}</li>
                {!bank ? <li>{x.factsCheck}</li> : null}
              </ul>
              {error ? (
                <p className={shell.error} role="alert">
                  {error}
                </p>
              ) : null}
              <button type="button" className={`${shell.action} ${shell.wide}`} onClick={() => void submit()} disabled={busy} aria-busy={busy || undefined}>
                {busy ? <ArcLoader size="sm" label={x.adding} tone="inherit" /> : <LockIcon className={shell.actionIcon} />}
                {bank ? x.bank.add : x.wallet.add}
              </button>
              <button type="button" className={styles.back} onClick={() => setStage('details')} disabled={busy}>
                <BackIcon />
                {x.change}
              </button>
            </>
          ) : (
            <>
              <ConfirmPanel
                embedded
                factors={confirmWith.factors}
                purpose={confirmWith.purpose}
                summary={bank ? x.bank.summary : x.wallet.summary}
                onVerified={confirmed}
              />
              <button type="button" className={styles.back} onClick={() => setStage('review')} disabled={busy}>
                <BackIcon />
                {x.back}
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
