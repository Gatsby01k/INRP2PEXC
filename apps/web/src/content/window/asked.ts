import type { Lang } from '../../i18n/lang.ts';

/** The two lines a deal is printed on: what was asked for, and about what it comes to. */
export interface AskedSide {
  readonly usdt: string;
  readonly rupees: string;
  /** The same lines over the figure that is worked out at the market's rate. */
  readonly usdtAbout: string;
  readonly rupeesAbout: string;
}

/**
 * What a door says to somebody who comes to it with a deal already written on the site (DECISIONS D-52): their slip was
 * not lost on the way, and how little is left before its price.
 */
export interface AskedWords {
  readonly title: string;
  readonly lede: string;
  /** The same where Telegram is offered: either way in also opens an account. */
  readonly ledeTelegram: string;
  readonly sell: AskedSide;
  readonly buy: AskedSide;
  /** For whoever has no account yet: all of what comes before the price. */
  readonly next: { readonly title: string; readonly sell: readonly (readonly [string, string])[]; readonly buy: readonly (readonly [string, string])[] };
}

const en: AskedWords = {
  title: 'Bhai has your slip.',
  lede: 'Come in for your exact price: we send a code to your email. New here? The same code opens your account.',
  ledeTelegram: 'Come in for your exact price, with Telegram or a code by email. New here? Either one opens your account.',
  sell: { usdt: 'You sell', rupees: 'You get', usdtAbout: 'You sell about', rupeesAbout: 'You get about' },
  buy: { usdt: 'You buy', rupees: 'You pay', usdtAbout: 'You get about', rupeesAbout: 'You pay about' },
  next: {
    title: 'New here? Three short steps',
    sell: [
      ['Your name', 'that opens your account'],
      ['Your bank', 'where the rupees go, added once'],
      ['Your exact price', 'you see it before you say yes'],
    ],
    buy: [
      ['Your name', 'that opens your account'],
      ['Your wallet and your bank', 'added once'],
      ['Your exact price', 'you see it before you say yes'],
    ],
  },
};

const hi: AskedWords = {
  title: 'आपकी पर्ची भाई के पास है।',
  lede: 'पक्का भाव लेने अंदर आएँ: आपके ईमेल पर एक कोड भेजेंगे। पहली बार आए हैं? इसी कोड से खाता खुल जाता है।',
  ledeTelegram: 'पक्का भाव लेने अंदर आएँ: Telegram से, या ईमेल पर कोड मँगाकर। पहली बार आए हैं? दोनों से खाता खुल जाता है।',
  sell: { usdt: 'आप बेचेंगे', rupees: 'आपको मिलेंगे', usdtAbout: 'आप बेचेंगे लगभग', rupeesAbout: 'आपको मिलेंगे लगभग' },
  buy: { usdt: 'आप ख़रीदेंगे', rupees: 'आप देंगे', usdtAbout: 'आपको मिलेंगे लगभग', rupeesAbout: 'आप देंगे लगभग' },
  next: {
    title: 'पहली बार? बस तीन छोटे कदम',
    sell: [
      ['आपका नाम', 'इसी से खाता खुलता है'],
      ['आपका बैंक', 'जहाँ रुपये आएँगे, बस एक बार जोड़ना है'],
      ['आपका पक्का भाव', 'हाँ कहने से पहले सामने होता है'],
    ],
    buy: [
      ['आपका नाम', 'इसी से खाता खुलता है'],
      ['आपका वॉलेट और बैंक', 'बस एक बार जोड़ने हैं'],
      ['आपका पक्का भाव', 'हाँ कहने से पहले सामने होता है'],
    ],
  },
};

const hg: AskedWords = {
  title: 'Aapki parchi Bhai ke paas hai.',
  lede: 'Pakka rate lene andar aayein: aapke email par ek code bhejenge. Pehli baar aaye hain? Isi code se account khul jaata hai.',
  ledeTelegram: 'Pakka rate lene andar aayein: Telegram se, ya email par code mangakar. Pehli baar aaye hain? Dono se account khul jaata hai.',
  sell: { usdt: 'Aap bechenge', rupees: 'Aapko milenge', usdtAbout: 'Aap bechenge lagbhag', rupeesAbout: 'Aapko milenge lagbhag' },
  buy: { usdt: 'Aap kharidenge', rupees: 'Aap denge', usdtAbout: 'Aapko milenge lagbhag', rupeesAbout: 'Aap denge lagbhag' },
  next: {
    title: 'Pehli baar? Bas teen chhote step',
    sell: [
      ['Aapka naam', 'isi se account khulta hai'],
      ['Aapka bank', 'jahan rupaye aayenge, bas ek baar jodna hai'],
      ['Aapka pakka rate', 'haan kehne se pehle saamne hota hai'],
    ],
    buy: [
      ['Aapka naam', 'isi se account khulta hai'],
      ['Aapka wallet aur bank', 'bas ek baar jodne hain'],
      ['Aapka pakka rate', 'haan kehne se pehle saamne hota hai'],
    ],
  },
};

export const ASKED_WORDS: Record<Lang, AskedWords> = { en, hi, hg };
