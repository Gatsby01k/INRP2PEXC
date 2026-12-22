import { describe, expect, it } from 'vitest';
import { groupAmountInput, sanitizeAmountInput, typeAmount } from '../src/format/amount-input.ts';

describe('exact amount entry', () => {
  it('drops separators, however the amount was grouped', () => {
    for (const raw of ['102550', '1,02,550', '102,550', '₹1,02,550', '₹ 1 02 550']) expect(sanitizeAmountInput(raw, 'INR')).toBe('102550');
  });

  it('refuses what is not an amount, and more decimals than the currency has', () => {
    for (const raw of ['12a', '1.2.3', '-5', '10.123']) expect(sanitizeAmountInput(raw, 'INR')).toBeNull();
    expect(sanitizeAmountInput('10.123456', 'USDT')).toBe('10.123456');
    expect(sanitizeAmountInput('10.1234567', 'USDT')).toBeNull();
  });

  it('shows rupees in lakhs and USDT in thousands, the decimals as typed (D-11)', () => {
    expect(groupAmountInput('102550', 'INR')).toBe('1,02,550');
    expect(groupAmountInput('10200000.5', 'INR')).toBe('1,02,00,000.5');
    expect(groupAmountInput('100000.', 'USDT')).toBe('100,000.');
    expect(groupAmountInput('0.50', 'USDT')).toBe('0.50');
    expect(groupAmountInput('', 'INR')).toBe('');
  });
});

/** A field at work: `|` is the caret, before the edit and after it, as a person sees it. */
function edit(before: string, currency: 'INR' | 'USDT', act: { type?: string; paste?: string; back?: true; forward?: true }): string {
  const caret = before.indexOf('|');
  const shown = before.replace('|', '');
  const current = shown.replace(/,/g, '');
  const put = act.type ?? act.paste ?? '';
  const raw = act.back ? shown.slice(0, Math.max(0, caret - 1)) + shown.slice(caret) : act.forward ? shown.slice(0, caret) + shown.slice(caret + 1) : shown.slice(0, caret) + put + shown.slice(caret);
  const next = typeAmount({
    raw,
    caret: act.back ? Math.max(0, caret - 1) : caret + put.length,
    current,
    currency,
    inputType: act.back ? 'deleteContentBackward' : act.forward ? 'deleteContentForward' : act.paste ? 'insertFromPaste' : 'insertText',
  });
  expect(next.shown.replace(/,/g, '')).toBe(next.value);
  return `${next.shown.slice(0, next.caret)}|${next.shown.slice(next.caret)}`;
}

describe('typing into a grouped amount', () => {
  it('groups as the digits come, with the caret at the end', () => {
    let field = '|';
    const seen: string[] = [];
    for (const digit of '10255050') seen.push((field = edit(field, 'INR', { type: digit })));
    expect(seen).toEqual(['1|', '10|', '102|', '1,025|', '10,255|', '1,02,550|', '10,25,505|', '1,02,55,050|']);
    expect(edit(edit('1,02,550|', 'INR', { type: '.' }), 'INR', { type: '5' })).toBe('1,02,550.5|');
  });

  it('keeps the caret beside its digit in the middle of the amount', () => {
    expect(edit('10|,000', 'INR', { type: '5' })).toBe('1,05|,000');
    expect(edit('1|,05,000', 'INR', { type: '2' })).toBe('12|,05,000');
    expect(edit('|5,000', 'INR', { type: '1' })).toBe('1|5,000');
    expect(edit('1,05|,000', 'INR', { back: true })).toBe('10|,000');
    expect(edit('100|,000', 'USDT', { type: '5' })).toBe('1,005|,000');
  });

  it('steps over a comma instead of stopping at it, either way', () => {
    expect(edit('1,05,|000', 'INR', { back: true })).toBe('1,05|,000');
    expect(edit('1,05|,000', 'INR', { forward: true })).toBe('1,05,|000');
    expect(edit('1,05,|000', 'INR', { forward: true })).toBe('10,5|00');
  });

  it('refuses a letter, a second point and a third paisa, and leaves the caret where it was', () => {
    expect(edit('1,0|5,000', 'INR', { type: 'a' })).toBe('1,0|5,000');
    expect(edit('1,05,000.5|', 'INR', { type: '.' })).toBe('1,05,000.5|');
    expect(edit('1,05,000.55|', 'INR', { type: '5' })).toBe('1,05,000.55|');
  });

  it('takes a pasted amount in either grouping, with its sign', () => {
    expect(edit('|', 'INR', { paste: '₹1,02,00,000.50' })).toBe('1,02,00,000.50|');
    expect(edit('|', 'INR', { paste: '10,200,000' })).toBe('1,02,00,000|');
    expect(edit('|', 'INR', { paste: 'about 5 lakh' })).toBe('|');
  });

  it('lets an amount with too many decimals for its currency be deleted digit by digit', () => {
    let field = '1,000.123456|';
    for (let i = 0; i < 4; i++) field = edit(field, 'INR', { back: true });
    expect(field).toBe('1,000.12|');
  });
});
