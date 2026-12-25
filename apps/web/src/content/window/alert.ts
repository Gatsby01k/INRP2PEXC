import type { Lang } from '../../i18n/lang.ts';

/** The quiet way out under a page's keys: a price to be told of on Telegram (ADR 0056). In the visitor's own voice. */
export interface AlertWords {
  /** What is pressed: the price waited for stands in it. */
  readonly tell: string;
  /** Beside it: how often, and where. */
  readonly how: string;
  /** The two steps of the price, for whoever hears the page. */
  readonly less: string;
  readonly more: string;
}

export const ALERT_WORDS: Record<Lang, AlertWords> = {
  en: { tell: 'Tell me when 1 USDT is {rate}', how: 'One message on Telegram', less: 'Half a rupee less', more: 'Half a rupee more' },
  hi: { tell: '1 USDT {rate} होते ही बताना', how: 'Telegram पर बस एक मैसेज', less: 'आधा रुपया कम', more: 'आधा रुपया ज़्यादा' },
  hg: { tell: '1 USDT {rate} hote hi batana', how: 'Telegram par bas ek message', less: 'Aadha rupaya kam', more: 'Aadha rupaya zyada' },
};
