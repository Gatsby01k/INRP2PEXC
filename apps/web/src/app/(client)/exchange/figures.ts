import { sanitizeAmountInput } from '@inrp2p/ui/format';

/** The two figures of a slip, by the currency each is in: the USDT, and the rupees they come to. */
export type Side = 'BASE' | 'QUOTE';

export const hasAmount = (value: string): boolean => /[1-9]/.test(value);

/** What a press of one of the window's keys makes of a figure: the one being written goes on, the other starts afresh. */
export const pressed = (field: Side, amount: string, same: boolean, key: string): string | null => {
  const now = same ? amount : '';
  return sanitizeAmountInput(now === '0' ? key.replace(/^0+/, '') : now + key, field === 'BASE' ? 'USDT' : 'INR');
};
