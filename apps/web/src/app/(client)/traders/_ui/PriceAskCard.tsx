'use client';

import { useId, useState } from 'react';
import type { PriceAskView } from '@inrp2p/traders';
import { formatCountdown, sanitizeAmountInput } from '@inrp2p/ui/format';
import { Serial } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import { useCommand } from '../../../../components/useCommand.tsx';
import { clock } from '../../../../i18n/clock.ts';
import { bidOnRfqAction } from '../../../../server/actions/traders.ts';
import { Field } from '../../_workspace/Field.tsx';
import { amountIn, plainRate, sentence, typedRate } from './format.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * A price INRP2P asks this trader for (ADR 0025): an amount no instant offer covered, put to a few traders at once. The
 * trader names its rate for the whole amount; it is firm until the request closes, and the best price gets the order —
 * opened and held then, straight away. Naming it again replaces the earlier rate. The clock is the server's.
 */
export function PriceAskCard({ ask, now, canAct }: { ask: PriceAskView; now: number; canAct: boolean }) {
  const { run, busy, error, dialog } = useCommand();
  const [value, setValue] = useState(typedRate(ask.yourRate));
  const titleId = useId();
  const remaining = Date.parse(ask.closesAt) - now;
  const closed = remaining <= 0;
  const buy = ask.side === 'BUY_USDT';
  const priced = /[1-9]/.test(value);

  const send = () => run(`Price ${ask.ref}`, (key) => bidOnRfqAction({ ref: ask.ref, rate: value }, key));

  return (
    <section className={t.slip} aria-labelledby={titleId}>
      <div className={w.head}>
        <h2 id={titleId} className={t.when}>
          {amountIn(ask.currency, ask.amount)} wants a price
        </h2>
        <Serial of={ask.ref} />
      </div>
      <p className={t.about}>
        <span>{buy ? 'They sell, you pay rupees.' : 'They buy, you send the USDT.'} The best price gets the order straight away.</span>
        <b className={t.left} aria-live="off">
          {closed ? 'Closed' : `${formatCountdown(remaining)} left`}
        </b>
      </p>
      {ask.yourRate ? <p className={t.small}>Your price {plainRate(ask.yourRate)} is in, firm until {clock(ask.closesAt)}.</p> : null}

      {!canAct ? (
        <p className={t.small}>Someone who can accept quotes for your account has to price this.</p>
      ) : (
        <form
          className={t.bid}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Field
            label="Your rate, ₹ per USDT, for the whole amount"
            inputMode="decimal"
            autoComplete="off"
            adornment="₹"
            value={value}
            onChange={(e) => {
              const next = sanitizeAmountInput(e.target.value, 'INR');
              if (next !== null) setValue(next);
            }}
          />
          <button type="submit" className={w.key} disabled={busy || closed || !priced} aria-busy={busy || undefined}>
            {busy ? 'Sending…' : `${ask.yourRate ? 'Change to' : 'Give'} ${priced ? `₹${value}` : 'my price'}`}
          </button>
        </form>
      )}
      {error ? (
        <p className={shell.error} role="alert">
          {sentence(error)}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
