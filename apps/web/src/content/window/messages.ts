import type { Lang } from '../../i18n/lang.ts';
import type { Says } from './exchange.ts';

/** Bhai's messages (`/notifications`), printed as one roll by day. Their titles are in `message-titles.ts`. */
export interface MessageWords {
  readonly title: string;
  readonly mark: string;
  readonly marking: string;
  readonly unmarked: string;
  /** Beside the title of one not opened yet, for whoever cannot see the ink. */
  readonly fresh: string;
  readonly today: string;
  readonly yesterday: string;
  readonly foot: string;
  readonly footFull: string;
  readonly empty: { readonly title: string; readonly body: string; readonly key: string };
  readonly about: { readonly title: string; readonly lines: readonly string[] };
  readonly telegram: { readonly title: string; readonly body: string; readonly key: string };
  readonly says: { readonly one: Says; readonly many: Says; readonly read: Says; readonly none: Says };
}

const en: MessageWords = {
  title: 'Notifications',
  mark: 'Mark all as read',
  marking: 'Marking as read',
  unmarked: 'Not marked. Reload the page and try again.',
  fresh: '(new)',
  today: 'Today',
  yesterday: 'Yesterday',
  foot: 'That is everything I have written to you.',
  footFull: 'The last {count} are printed here. Every deal keeps its own in the Passbook.',
  empty: { title: 'Nothing to tell you yet', body: 'The moment a price is ready or a deal moves, it is printed here.', key: 'Get a price' },
  about: { title: 'What I write about', lines: ['A price that is ready for you', 'Your move in a deal, and its time', 'Rupees and USDT that arrived', 'Any change to your bank, wallet or team'] },
  telegram: { title: 'Get these on Telegram', body: 'The same lines, the moment they happen, with the deal one tap away.', key: 'Connect Telegram' },
  says: {
    one: { led: '1 NEW', line: 'The one with the ink on it. A tap opens what it is about.' },
    many: { led: '{count} NEW', line: 'The ones with the ink on them. The newest is on top.' },
    read: { led: 'ALL READ', line: 'Nothing here is waiting for you. I write when something moves.' },
    none: { led: 'QUIET', line: 'You will hear from me when there is something to do.' },
  },
};

const hi: MessageWords = {
  title: 'भाई के संदेश',
  mark: 'सब पढ़ लिए',
  marking: 'पढ़ा हुआ मान रहे हैं',
  unmarked: 'नहीं हो पाया। पेज दोबारा खोलकर फिर कोशिश करें।',
  fresh: '(नया)',
  today: 'आज',
  yesterday: 'कल',
  foot: 'बस, इतना ही लिखा है मैंने आपको।',
  footFull: 'यहाँ पिछले {count} संदेश छपे हैं। हर सौदा अपना हिसाब पासबुक में रखता है।',
  empty: { title: 'अभी बताने को कुछ नहीं', body: 'भाव तैयार होते ही या सौदा आगे बढ़ते ही यहाँ छप जाएगा।', key: 'भाव लें' },
  about: { title: 'मैं कब लिखता हूँ', lines: ['जब आपका भाव तैयार हो', 'जब सौदे में आपकी बारी हो', 'जब रुपये या USDT पहुँचें', 'जब आपके बैंक, वॉलेट या टीम में कुछ बदले'] },
  telegram: { title: 'यही सब Telegram पर पाएँ', body: 'यही संदेश, उसी पल। सौदा एक टैप में खुल जाता है।', key: 'Telegram जोड़ें' },
  says: {
    one: { led: '1 नया', line: 'जिस पर स्याही लगी है। टैप करें, बात खुल जाएगी।' },
    many: { led: '{count} नए', line: 'जिन पर स्याही लगी है। सबसे नया सबसे ऊपर है।' },
    read: { led: 'सब पढ़ लिया', line: 'यहाँ कुछ आपका इंतज़ार नहीं कर रहा। कुछ होगा तो मैं लिखूँगा।' },
    none: { led: 'सब शांत है', line: 'जब कुछ करना होगा, मैं आपको बता दूँगा।' },
  },
};

const hg: MessageWords = {
  title: 'Bhai ke messages',
  mark: 'Sab padh liye',
  marking: 'Padha hua maan rahe hain',
  unmarked: 'Nahi ho paya. Page dobara kholkar phir koshish karein.',
  fresh: '(naya)',
  today: 'Aaj',
  yesterday: 'Kal',
  foot: 'Bas, itna hi likha hai maine aapko.',
  footFull: 'Yahan pichhle {count} messages chhape hain. Har deal apna hisaab Passbook mein rakhti hai.',
  empty: { title: 'Abhi batane ko kuch nahi', body: 'Price taiyaar hote hi ya deal aage badhte hi yahan chhap jayega.', key: 'Price lein' },
  about: { title: 'Main kab likhta hoon', lines: ['Jab aapka price taiyaar ho', 'Jab deal mein aapki baari ho', 'Jab rupaye ya USDT pahunchein', 'Jab aapke bank, wallet ya team mein kuch badle'] },
  telegram: { title: 'Yahi sab Telegram par paayein', body: 'Yahi messages, usi pal. Deal ek tap mein khul jaati hai.', key: 'Telegram jodein' },
  says: {
    one: { led: '1 NAYA', line: 'Jis par ink lagi hai. Tap karein, baat khul jayegi.' },
    many: { led: '{count} NAYE', line: 'Jin par ink lagi hai. Sabse naya sabse upar hai.' },
    read: { led: 'SAB PADH LIYA', line: 'Yahan kuch aapka intezaar nahi kar raha. Kuch hoga toh main likhunga.' },
    none: { led: 'SAB SHAANT', line: 'Jab kuch karna hoga, main aapko bata dunga.' },
  },
};

export const MESSAGE_WORDS: Record<Lang, MessageWords> = { en, hi, hg };
