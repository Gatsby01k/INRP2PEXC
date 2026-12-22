import { type CurrencyCode, exponentOf, groupRupees } from '@inrp2p/kernel';
import { groupDigits } from './number.ts';

/** What stands between or beside the digits of an amount without being part of it: commas, spaces, a pasted `₹`. */
const SEPARATORS = /[₹,\s]/g;

/**
 * Exact amount entry. Accepts only digits and one decimal point, and refuses to accept more
 * fractional digits than the currency has — it never rounds what a person typed. Separators are dropped, so an amount
 * reads the same however it was grouped.
 */
export function sanitizeAmountInput(raw: string, currency: CurrencyCode): string | null {
  const cleaned = raw.replace(SEPARATORS, '');
  if (cleaned === '') return '';
  const m = /^(\d*)(\.(\d*))?$/.exec(cleaned);
  if (!m) return null;
  const whole = (m[1] ?? '').replace(/^0+(?=\d)/, '');
  const fraction = m[3];
  if (fraction !== undefined && fraction.length > exponentOf(currency)) return null;
  if (whole.length > 15) return null;
  return fraction === undefined ? whole : `${whole || '0'}.${fraction}`;
}

/**
 * An amount being typed, as its field shows it: the whole part grouped as its currency is — rupees in lakhs, USDT in
 * thousands (D-11) — and what follows the point exactly as typed.
 */
export function groupAmountInput(value: string, currency: CurrencyCode): string {
  const point = value.indexOf('.');
  const whole = point === -1 ? value : value.slice(0, point);
  if (!/^\d+$/.test(whole)) return value;
  return `${(currency === 'INR' ? groupRupees : groupDigits)(whole)}${point === -1 ? '' : value.slice(point)}`;
}

/** An edit of a field that shows its amount grouped: the plain amount, the text to show, and the caret's place in it. */
export interface TypedAmount {
  readonly value: string;
  readonly shown: string;
  readonly caret: number;
}

/**
 * What a person's edit of a grouped field comes to. `raw` and `caret` are the field as the browser left it, `current` the
 * plain amount before the edit, `inputType` the browser's name for the edit.
 *
 * The caret stays beside the digit it was beside, so the middle of a long amount can be edited, and deleting over a comma
 * steps past it instead of stopping there. An edit that is not an amount is refused: the amount and the caret stay as
 * they were. Deleting is never refused — a USDT amount whose field was turned to rupees may have more decimals than
 * rupees do, and has to come off digit by digit like any other.
 */
export function typeAmount(edit: { readonly raw: string; readonly caret: number; readonly current: string; readonly currency: CurrencyCode; readonly inputType?: string }): TypedAmount {
  const { raw, caret, current, currency, inputType = '' } = edit;
  const cleaned = raw.replace(SEPARATORS, '');
  const deleted = inputType.startsWith('delete') && /^\d*\.?\d*$/.test(cleaned) ? cleaned : null;
  const value = sanitizeAmountInput(raw, currency) ?? deleted ?? current;
  const shown = groupAmountInput(value, currency);
  let after = raw.slice(caret).replace(SEPARATORS, '').length;
  let at = shown.length;
  for (; at > 0 && after > 0; at -= 1) if (shown[at - 1] !== ',') after -= 1;
  // Between a comma and its digit the caret stands before the comma, where the last digit was typed; deleting forwards,
  // it has to be past it, or the next press would only take the same comma away again.
  if (inputType !== 'deleteContentForward') while (at > 0 && shown[at - 1] === ',') at -= 1;
  return { value, shown, caret: at };
}
