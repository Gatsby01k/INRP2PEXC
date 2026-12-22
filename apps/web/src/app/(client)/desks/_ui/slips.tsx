'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Rate } from '@inrp2p/kernel';
import type { ClientQuoteView } from '@inrp2p/quotes';
import { formatRate } from '@inrp2p/ui/format';
import { Serial, Slip } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import type { DeskWords } from '../../../../content/window/desks.ts';
import { clock } from '../../../../i18n/clock.ts';
import { say } from '../../../../i18n/lang.ts';
import { Key } from '../../_window/Key.tsx';
import { useWindow } from '../../../../components/window/words.tsx';
import { sentence } from '../../desk/_ui/format.ts';
import s from '../../exchange/slip.module.css';

/** A trader's price whose time is up: what it was, and the key that asks for the next one. */
export function RanOut({ quote, words: x, busy, error, onAgain, children }: { quote: ClientQuoteView; words: DeskWords['held']; busy: boolean; error: string | null; onAgain: () => void; children?: ReactNode }) {
  const { lang } = useWindow();
  return (
    <>
      <Slip data-ask="" aria-labelledby="slip-title">
        <div className={w.head}>
          <h2 id="slip-title" className={w.title}>
            {x.ran}
          </h2>
          <Serial of={quote.ref} />
        </div>
        <p className={s.said} role="status">
          {say(x.ranLine, { rate: formatRate(Rate.parse(quote.clientRate, 'CLIENT')).replace('₹', ''), time: clock(quote.expiresAt!, lang) })}
        </p>
        <div className={s.go}>
          <Key onClick={onAgain} busy={busy} busyLabel={x.again} data-testid="ask-again">
            {x.again}
          </Key>
        </div>
        {error ? (
          <p className={s.missing} role="alert">
            {sentence(error)}
          </p>
        ) : null}
      </Slip>
      {children}
    </>
  );
}

/** What is said under a shutter that is down, and the window that is open. */
export function ShutSlip({ title, line, label }: { title: string; line: string; label: string }) {
  return (
    <Slip aria-labelledby="slip-title">
      <h2 id="slip-title" className={w.title}>
        {title}
      </h2>
      <p className={s.said}>{line}</p>
      <div className={s.go}>
        <Link className={w.key} href="/exchange">
          {label}
        </Link>
      </div>
    </Slip>
  );
}
