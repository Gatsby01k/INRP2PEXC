'use client';

import { useCallback, useEffect, useState } from 'react';
import { checkBankSms, readBankSms, type BankSms, type BankSmsCheck } from '@inrp2p/kernel';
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
    // A private window keeps nothing; the page simply asks again next time.
  }
}

export interface BankSmsQuestion {
  readonly dealRef: string;
  /** The rupees the deal is for, as a decimal string. */
  readonly amount: string;
  /** The buyer's reference, once it has said it paid. */
  readonly reference?: string | null;
  /** The last digits of the account the deal pays to. */
  readonly accountTail?: string | null;
  /** A message that was read: the confirming form may take the sender's name from it. */
  readonly onRead?: ((check: BankSmsCheck) => void) | undefined;
}

/**
 * ADR 0036: Bhai reads the bank's own SMS for the person the rupees are paid to, on an Android phone with the INRP2P
 * app. `start` opens the app's watcher (it waits up to half an hour; Android asks before it shares any one message);
 * the message comes back to this page in its address fragment, is read here, on the phone, and only what was read is
 * kept for this tab. It decides nothing: the person still confirms.
 *
 * Null where there is nothing to offer and nothing was read. A page draws the answer its own way.
 */
export function useBankSms({ dealRef, amount, reference = null, accountTail = null, onRead }: BankSmsQuestion): {
  /** What the message says against the deal; null until one was read. */
  readonly check: BankSmsCheck | null;
  /** A message came that no watch started here asked for: Bhai cannot vouch for it. */
  readonly unasked: boolean;
  /** The way to start a watch, on a phone that can; `onClick` keeps the nonce the answer has to carry. */
  readonly watch: { readonly href: string; readonly onClick: () => void } | null;
} | null {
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
  const onClick = () => {
    if (!nonce) return;
    try {
      localStorage.setItem(watchKey(dealRef), watchValue(nonce, Date.now()));
    } catch {
      // A browser that keeps nothing cannot be answered: the page then says it cannot vouch for the message.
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

  const href = (() => {
    if (typeof window === 'undefined') return '#';
    const query = `ref=${encodeURIComponent(dealRef)}&amount=${encodeURIComponent(amount)}&back=${encodeURIComponent(window.location.pathname)}${nonce ? `&nonce=${nonce}` : ''}`;
    const fallback = appGet ? `;S.browser_fallback_url=${encodeURIComponent(appGet)}` : '';
    return `intent://sms-check?${query}#Intent;scheme=inrp2p;package=${ANDROID_PACKAGE}${fallback};end`;
  })();
  return { check, unasked, watch: android ? { href, onClick } : null };
}
