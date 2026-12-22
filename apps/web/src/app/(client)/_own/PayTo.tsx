'use client';

import type { ReactNode } from 'react';
import { QrCode } from '@inrp2p/ui';
import { CopyIcon, useCopy } from '../_deal/Copy.tsx';
import { Sum } from './Coins.tsx';
import w from '../../../components/window/window.module.css';
import p from './papers.module.css';

/** The sum to send, whole, with the square that copies it without its commas. */
function Exactly({ shown, value }: { shown: string; value: string }) {
  const { copied, copy } = useCopy(value);
  return (
    <div className={p.exactly}>
      <Sum value={shown} />
      <button type="button" data-on={copied || undefined} onClick={() => void copy()} title={copied ? 'Copied' : 'Copy the amount'}>
        <CopyIcon done={copied} size={26} />
        <span className="ix-visually-hidden" aria-live="polite">
          {copied ? 'Copied' : 'Copy the amount'}
        </span>
      </button>
    </div>
  );
}

/**
 * Where to send, on a trader's paper: how much, when it is known; the whole address, because it is what a careful person
 * compares, its code for the phone's camera, and one key that copies it.
 */
export function PayTo({ address, amount, about, qrLabel = `QR code for deposit address ${address}`, tone = 'orange', children }: { address: string; amount?: { readonly shown: string; readonly copy: string } | null; about: ReactNode; qrLabel?: string; tone?: 'orange' | 'black' | 'paper'; children?: ReactNode }) {
  const { copied, copy } = useCopy(address);
  return (
    <div className={p.payTo} role="group" aria-label="Deposit instructions">
      {amount ? <Exactly shown={amount.shown} value={amount.copy} /> : null}
      <div className={p.address}>
        <div>
          <span>{about}</span>
          <code>
            <b>{address.slice(0, 6)}</b>
            {address.slice(6, -6)}
            <b>{address.slice(-6)}</b>
          </code>
        </div>
        <QrCode value={address} label={qrLabel} className={p.qr} />
      </div>
      <button type="button" className={w.key} data-tone={tone === 'orange' ? undefined : tone} onClick={() => void copy()}>
        <CopyIcon done={copied} />
        <span aria-live="polite">{copied ? 'Copied' : 'Copy the address'}</span>
      </button>
      {children}
    </div>
  );
}
