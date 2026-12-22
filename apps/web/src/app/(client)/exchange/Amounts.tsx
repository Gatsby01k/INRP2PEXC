'use client';

import type { CSSProperties, RefObject } from 'react';
import { Money } from '@inrp2p/kernel';
import { groupDigits, rupeesInWords } from '@inrp2p/ui/format';
import { amountField } from '../../../components/amount-field.ts';
import { wideEms } from '../../../components/figure.ts';
import w from '../../../components/window/window.module.css';
import type { Sides } from '../../../content/window/exchange.ts';
import { useWindow } from '../../../components/window/words.tsx';
import { type Side, hasAmount } from './figures.ts';
import s from './slip.module.css';

/**
 * The two figures a slip is about: the USDT as large as the paper carries them, and under them the rupees, in figures and
 * in words. Either can be typed; until one is, the sizes people usually ask for stand in the second's place.
 */
export function Amounts({
  id,
  side,
  usdt,
  rupees,
  fixed,
  about = false,
  known,
  onKeys,
  thumb,
  missing,
  label,
  noRate,
  quick,
  words: x,
  base,
  quote,
  onOpen,
  onPut,
}: {
  id: string;
  side: keyof Sides;
  usdt: string;
  rupees: string;
  /** The figure that was typed; the other is worked out from it. */
  fixed: Side;
  /** The worked-out USDT are printed lighter where the rate they come from is only about. */
  about?: boolean;
  /** Whether the rupees can be worked out at all. */
  known: boolean;
  /** The figure the window's keys are typing into, on a phone. */
  onKeys: Side | null;
  thumb: boolean;
  missing: string | null;
  label: string;
  noRate: string;
  quick: readonly string[];
  words: { readonly amount: Sides; readonly rupees: Sides; readonly quick: string };
  base: RefObject<HTMLInputElement | null>;
  quote: RefObject<HTMLInputElement | null>;
  onOpen: (field: Side) => void;
  onPut: (field: Side, value: string | null) => void;
}) {
  const { lang } = useWindow();
  const shape = (value: string) => ({ '--ems': Math.max(0.745, wideEms(value)).toFixed(2) }) as CSSProperties;
  const baseField = amountField('USDT', usdt, (v) => onPut('BASE', v));
  const quoteField = amountField('INR', rupees, (v) => onPut('QUOTE', v));
  const mode = thumb ? 'none' : 'decimal';
  const written = hasAmount(fixed === 'BASE' ? usdt : rupees);

  return (
    <>
      <div className={`${w.wide} ${s.amount}`} style={shape(baseField.value || '0')} data-on={onKeys === 'BASE' || undefined} data-about={about || undefined} data-missing={missing ? '' : undefined} onClick={() => base.current?.focus()}>
        <input
          ref={base}
          {...baseField}
          style={undefined}
          inputMode={mode}
          placeholder="0"
          aria-label={x.amount[side]}
          aria-invalid={missing ? true : undefined}
          aria-describedby={missing ? `${id}-missing` : undefined}
          onFocus={() => onOpen('BASE')}
          enterKeyHint="go"
        />
        <i>USDT</i>
      </div>
      {missing ? (
        <p id={`${id}-missing`} className={s.missing} role="alert">
          {missing}
        </p>
      ) : null}

      {written || onKeys === 'QUOTE' ? (
        <div className={s.get}>
          <div className={s.getRow} onClick={() => quote.current?.focus()}>
            <span>{label}</span>
            {rupees || fixed === 'QUOTE' || onKeys === 'QUOTE' || known ? (
              <span className={`${w.wide} ${s.rupees}`} style={shape(quoteField.value || '0')} data-on={onKeys === 'QUOTE' || undefined}>
                ₹<input ref={quote} {...quoteField} style={undefined} inputMode={mode} placeholder="0" aria-label={x.rupees[side]} onFocus={() => onOpen('QUOTE')} enterKeyHint="go" />
              </span>
            ) : (
              <b>{noRate}</b>
            )}
          </div>
          <p className={w.words}>{hasAmount(rupees) ? rupeesInWords(Money.parse(rupees.replace(/\.$/, ''), 'INR'), lang === 'hi' ? 'hi' : 'en') : '\u00a0'}</p>
        </div>
      ) : quick.length === 0 ? null : (
        <div className={s.quick} role="group" aria-label={x.quick}>
          {quick.map((q) => (
            <button key={q} type="button" className={s.chip} onClick={() => onPut('BASE', q)}>
              {groupDigits(q)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
