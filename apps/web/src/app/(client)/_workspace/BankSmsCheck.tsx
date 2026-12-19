'use client';

import { useCallback, useEffect, useState } from 'react';
import { Money, checkBankSms, readBankSms, type BankSms, type BankSmsCheck as Check } from '@inrp2p/kernel';
import { formatInr } from '@inrp2p/ui/format';
import styles from './bank-sms.module.css';
import { BANK_SMS_HASH, keptNonce, newNonce, returnedSms, watchKey, watchValue } from './bank-sms-watch.ts';

const ANDROID_PACKAGE = 'com.inrp2p.app';
const storeKey = (dealRef: string): string => `inrp2p:bank-sms:${dealRef}`;

const kept = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * What this page's address brings back, if the app just opened it with an SMS — then the address is cleaned of it. A
 * message is read only when it answers the watch this browser started for the deal, and only once (`bank-sms-watch`).
 */
function takeFromHash(dealRef: string): BankSms | 'UNASKED' | null {
  const hash = window.location.hash.slice(1);
  if (!hash.startsWith(`${BANK_SMS_HASH}=`)) return null;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  const answer = returnedSms(hash, keptNonce(kept(watchKey(dealRef)), Date.now()));
  if (answer?.kind !== 'SMS') return 'UNASKED';
  try {
    localStorage.removeItem(watchKey(dealRef));
  } catch {
    // Nothing was kept, so nothing is left to take it again.
  }
  return readBankSms(answer.text);
}

function remembered(dealRef: string): BankSms | null {
  try {
    const raw = sessionStorage.getItem(storeKey(dealRef));
    return raw ? (JSON.parse(raw) as BankSms) : null;
  } catch {
    return null;
  }
}

function remember(dealRef: string, sms: BankSms): void {
  try {
    // What was read, not the message: the amount, the reference, the sender, the account's last digits.
    sessionStorage.setItem(storeKey(dealRef), JSON.stringify(sms));
  } catch {
    // A private window keeps nothing; the card simply asks again next time.
  }
}

const rupees = (amount: string): string => formatInr(Money.parse(amount, 'INR'), { fraction: 'always' });

function BhaiMark() {
  return (
    <span className={styles.bhai} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <rect x="4" y="6" width="16" height="12" rx="4" />
        <circle cx="9.5" cy="12" r="1.4" />
        <circle cx="14.5" cy="12" r="1.4" />
        <path d="M12 6V3.5" />
      </svg>
    </span>
  );
}

/**
 * ADR 0036: Bhai reads the bank's own SMS for the person the rupees are paid to, on an Android phone with the INRP2P
 * app. "Watch for the SMS" opens the app's watcher (it waits up to half an hour; Android asks before it shares any one
 * message); the message comes back to this page in its address fragment, is read here, on the phone, and only what was
 * read is kept for this tab. What it shows: money in or not, the amount against the deal's to the paisa, who sent it,
 * the reference against the buyer's, the account against the deal's. It decides nothing: the person still confirms.
 * An Android phone without the app is sent to get it; elsewhere the card is not drawn.
 */
export function BankSmsCheck({
  dealRef,
  amount,
  reference = null,
  accountTail = null,
  onRead,
}: {
  dealRef: string;
  /** The rupees the deal is for, as a decimal string. */
  amount: string;
  /** The buyer's reference, once it has said it paid. */
  reference?: string | null;
  /** The last digits of the account the deal pays to. */
  accountTail?: string | null;
  /** A message that matches: the confirming form may take the sender's name from it. */
  onRead?: (check: Check) => void;
}) {
  const [android, setAndroid] = useState(false);
  const [sms, setSms] = useState<BankSms | null>(null);
  const [unasked, setUnasked] = useState(false);
  const [appGet, setAppGet] = useState<string | null>(null);
  const [nonce, setNonce] = useState<string | null>(null);

  const take = useCallback(() => {
    const read = takeFromHash(dealRef);
    if (read === 'UNASKED') {
      setUnasked(true);
    } else if (read) {
      remember(dealRef, read);
      setSms(read);
      setUnasked(false);
      setNonce(newNonce(crypto.getRandomValues(new Uint8Array(16))));
    }
  }, [dealRef]);

  /** The watch starts here: its nonce is kept for the page the app comes back to. */
  const startWatch = () => {
    if (!nonce) return;
    try {
      localStorage.setItem(watchKey(dealRef), watchValue(nonce, Date.now()));
    } catch {
      // A browser that keeps nothing cannot be answered: the card then says it cannot vouch for the message.
    }
  };

  useEffect(() => {
    setNonce(newNonce(crypto.getRandomValues(new Uint8Array(16))));
    setAndroid(/Android/i.test(navigator.userAgent));
    setAppGet(document.querySelector<HTMLElement>('[data-app-get]')?.dataset.appGet ?? null);
    setSms(remembered(dealRef));
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, [dealRef, take]);

  const check = sms ? checkBankSms(sms, { amount, reference, accountTail }) : null;
  useEffect(() => {
    if (check && onRead) onRead(check);
    // Once per message read, not on every render of the form around it.
  }, [sms]);

  if (!android && !check && !unasked) return null;

  const watch = (() => {
    if (typeof window === 'undefined') return '#';
    const query = `ref=${encodeURIComponent(dealRef)}&amount=${encodeURIComponent(amount)}&back=${encodeURIComponent(window.location.pathname)}${nonce ? `&nonce=${nonce}` : ''}`;
    const fallback = appGet ? `;S.browser_fallback_url=${encodeURIComponent(appGet)}` : '';
    return `intent://sms-check?${query}#Intent;scheme=inrp2p;package=${ANDROID_PACKAGE}${fallback};end`;
  })();

  if (!check && unasked) {
    return (
      <div className={styles.card} data-tone="danger" role="status" data-testid="bank-sms">
        <BhaiMark />
        <div className={styles.text}>
          <strong>Bhai can’t vouch for this SMS</strong>
          <span>It didn’t come from a watch you started here. Check the money in your bank app before you release. Using the INRP2P app? Update it, then watch again.</span>
        </div>
        {android ? (
          <a className={styles.again} href={watch} onClick={startWatch}>
            Watch for the SMS
          </a>
        ) : null}
      </div>
    );
  }

  if (!check) {
    return (
      <div className={styles.card} data-tone="idle" data-testid="bank-sms">
        <BhaiMark />
        <div className={styles.text}>
          <strong>Let Bhai read your bank’s SMS</strong>
          <span>Start before the money comes. When your bank’s SMS arrives, Android asks first — tap Allow, and Bhai checks the amount and who sent it.</span>
        </div>
        <a className={styles.watch} href={watch} onClick={startWatch} data-testid="bank-sms-watch">
          Watch for the SMS
        </a>
      </div>
    );
  }

  const { verdict, sms: read, referenceMatches, accountMatches } = check;
  const from = read.senderName ?? read.senderVpa;
  return (
    <div className={styles.card} data-tone={verdict === 'MATCH' ? 'match' : verdict === 'AMOUNT_DIFFERS' ? 'danger' : 'idle'} role="status" data-testid="bank-sms">
      <BhaiMark />
      <div className={styles.text}>
        {verdict === 'MATCH' ? (
          <strong>
            Your bank’s SMS: {rupees(read.amount!)} received{read.rail ? ` by ${read.rail}` : ''}
          </strong>
        ) : verdict === 'AMOUNT_DIFFERS' ? (
          <strong>
            Your bank says {rupees(read.amount!)}, not {rupees(amount)}. Don’t release.
          </strong>
        ) : (
          <strong>That SMS is not money in for this deal.</strong>
        )}
        {verdict === 'MATCH' || verdict === 'AMOUNT_DIFFERS' ? (
          <dl className={styles.facts}>
            {from ? (
              <div>
                <dt>From</dt>
                <dd>{from}</dd>
              </div>
            ) : null}
            {read.reference ? (
              <div>
                <dt>Reference</dt>
                <dd>
                  <span className={styles.mono}>{read.reference}</span>
                  {referenceMatches === true ? <em data-ok="">same as the buyer’s</em> : referenceMatches === false ? <em data-bad="">not the buyer’s</em> : null}
                </dd>
              </div>
            ) : null}
            {read.accountTail ? (
              <div>
                <dt>To</dt>
                <dd>
                  account ••{read.accountTail}
                  {accountMatches === true ? <em data-ok="">this deal’s</em> : accountMatches === false ? <em data-bad="">another account</em> : null}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <span className={styles.small}>Count it only if it came from your bank’s name (like HDFCBK or SBIUPI), never from a phone number.</span>
      </div>
      {android ? (
        <a className={styles.again} href={watch} onClick={startWatch}>
          Read another SMS
        </a>
      ) : null}
    </div>
  );
}
