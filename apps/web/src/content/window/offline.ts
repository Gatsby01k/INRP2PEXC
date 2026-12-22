import type { Lang } from '../../i18n/lang.ts';

/** The page of a phone with no connection (`server/offline-page.ts`): what is true meanwhile, and that it ends by itself. */
export interface OfflineWords {
  readonly heading: string;
  readonly body: string;
  readonly key: string;
  readonly waiting: string;
}

export const OFFLINE_WORDS: Record<Lang, OfflineWords> = {
  en: {
    heading: 'No internet right now',
    body: 'Nothing is lost: a deal’s USDT stays locked with Bhai while you are away. This page comes back by itself the moment the connection does.',
    key: 'Try again',
    waiting: 'Waiting for the connection',
  },
  hi: {
    heading: 'अभी इंटरनेट नहीं है',
    body: 'कुछ नहीं खोया: सौदे के USDT भाई के पास ही लॉक रहते हैं। इंटरनेट लौटते ही यह पेज अपने आप खुल जाएगा।',
    key: 'फिर से देखें',
    waiting: 'इंटरनेट का इंतज़ार है',
  },
  hg: {
    heading: 'Abhi internet nahi hai',
    body: 'Kuch nahi khoya: deal ke USDT Bhai ke paas hi lock rehte hain. Internet aate hi yeh page apne aap khul jaayega.',
    key: 'Phir se dekhein',
    waiting: 'Internet ka intezaar hai',
  },
};
