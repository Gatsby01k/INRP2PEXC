import { Money } from '@inrp2p/kernel';
import { rupeesInWords } from '@inrp2p/ui/format';
import { type Lang, say } from '../../../i18n/lang.ts';
import { legAmount } from '../exchange/amounts.ts';
import { paise } from '../exchange/print.ts';
import type { DealFacts } from './facts.ts';

/** The deal's own figures as they are printed, for the lines that name them. A shortened address is one word there: no line ends inside it. */
export function printed(f: DealFacts): { readonly usdt: string; readonly inr: string; readonly rate: string; readonly to: string } {
  return { usdt: legAmount(f.usdt, 'USDT'), inr: `₹${legAmount(f.inr, 'INR')}`, rate: paise(f.rate)!, to: f.to.replace('…', '…\u2060') };
}

/** `Rupees fifty-one thousand two hundred seventy-five only`, in the page's language. */
export const inWords = (inr: string, lang: Lang): string => rupeesInWords(Money.parse(inr, 'INR'), lang === 'hi' ? 'hi' : 'en');

/** A line of the deal's words with its figures in it, and whatever else the line names. */
export const tell = (f: DealFacts, line: string, more: Readonly<Record<string, string | number>> = {}): string => say(line, { ...printed(f), ...more });
