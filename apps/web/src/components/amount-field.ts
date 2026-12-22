import type { CSSProperties, ChangeEvent } from 'react';
import { groupAmountInput, typeAmount } from '@inrp2p/ui/format';
import { figureEms } from './figure.ts';

/**
 * The props of a field an amount is typed into: it shows the amount grouped as its currency is — rupees in lakhs, USDT
 * in thousands (D-11) — while `value` stays the plain decimal the commands take. Spread onto an `<input>` or a `Field`.
 * `--ems` is the figure's width: a field set large divides its room by it, so a crore gets smaller type, never cut.
 */
export function amountField(currency: 'INR' | 'USDT', value: string, onValue: (value: string) => void) {
  const shown = groupAmountInput(value, currency);
  return {
    inputMode: 'decimal' as const,
    autoComplete: 'off',
    value: shown,
    style: { '--ems': Math.max(1, figureEms(shown)).toFixed(2) } as CSSProperties,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      const edit = typeAmount({ raw: el.value, caret: el.selectionStart ?? el.value.length, current: value, currency, inputType: (e.nativeEvent as InputEvent).inputType ?? '' });
      // The field is given the very text React is about to render, so React leaves it, and the caret, alone.
      el.value = edit.shown;
      el.setSelectionRange(edit.caret, edit.caret);
      if (edit.value !== value) onValue(edit.value);
    },
  };
}
