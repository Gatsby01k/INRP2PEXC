import type { Lang } from '../../i18n/lang.ts';
import type { Says } from './exchange.ts';

/**
 * Bring a bhai (ADR 0039), as the person who brings sees it: what their link is worth, the stub to tear off and send,
 * and what has come from it. `{pct}` is their share of our fee, `{months}` how long it lasts.
 */
export interface InviteWords {
  readonly title: string;
  readonly offer: string;
  readonly soon: { readonly title: string; readonly body: string; readonly earn: string; readonly says: Says };
  readonly stub: { readonly over: string; readonly whatsapp: string; readonly telegram: string; readonly other: string; readonly copy: string; readonly copied: string };
  /** What the message around the link says, in the sender's own language. */
  readonly message: string;
  readonly came: {
    readonly title: string;
    readonly from: { readonly one: string; readonly many: string; readonly none: string };
    readonly ready: string;
    readonly withdraw: string;
    readonly asking: string;
    readonly asked: string;
    readonly onWay: string;
    readonly noWallet: string;
    readonly addWallet: string;
    readonly min: string;
  };
  readonly people: { readonly title: string; readonly none: string; readonly one: string; readonly many: string; readonly until: string };
  readonly payouts: { readonly title: string; readonly sent: string; readonly onWay: string };
  readonly how: { readonly title: string; readonly lines: readonly (readonly [line: string, note: string])[] };
  readonly says: { readonly none: Says; readonly torn: Says; readonly some: Says };
}

const en: InviteWords = {
  title: 'Bring a bhai',
  offer: 'of our fee on every deal your friends make, for {months} months. In USDT, to your own wallet.',
  soon: {
    title: 'Not open yet',
    body: 'Here you will have your own link to send, and a share of our fee on every deal your friends make.',
    earn: 'Each finished deal adds a share of our fee to yours, in USDT.',
    says: { led: 'COMING SOON', line: 'Your deals go on as before. This slip fills in when it opens.' },
  },
  stub: { over: 'Your link', whatsapp: 'Send on WhatsApp', telegram: 'Telegram', other: 'Another app', copy: 'Copy', copied: 'Copied' },
  message: 'I deal in USDT on INRP2P. Bhai holds the USDT until the rupees are in the seller’s bank. Open your account with my link:',
  came: {
    title: 'What came from it',
    from: { one: 'earned from one person and {deals}', many: 'earned from {people} people and {deals}', none: 'Nobody has finished a deal yet. It counts from their first one.' },
    ready: 'Ready to withdraw',
    withdraw: 'Withdraw to {wallet}',
    asking: 'Asking',
    asked: '{amount} USDT is on its way to {wallet}.',
    onWay: '{amount} USDT is on its way to you.',
    noWallet: 'Add a TRC20 wallet, and you can withdraw it.',
    addWallet: 'Add a wallet',
    min: 'You can withdraw from {amount} USDT.',
  },
  people: { title: 'Who came', none: 'no deals yet', one: 'one deal', many: '{count} deals', until: 'until {date}' },
  payouts: { title: 'Sent to you', sent: 'Sent', onWay: 'On its way' },
  how: {
    title: 'How it works',
    lines: [
      ['Send your link', 'On WhatsApp, on Telegram, to anyone who sells or buys USDT.'],
      ['They open an account', 'Through your link, to deal or to run a desk of their own.'],
      ['They deal, you earn', 'Each finished deal adds {pct} of our fee to yours, for {months} months.'],
    ],
  },
  says: {
    none: { led: 'WHO DO YOU KNOW?', line: 'One message to a friend who sells USDT. I look after them from there.' },
    torn: { led: 'ONE MORE?', line: 'The link does not run out. Everyone who opens an account through it counts.' },
    some: { led: 'GOOD PEOPLE', line: 'I look after everyone you bring as I look after you. Send it to one more.' },
  },
};

const hi: InviteWords = {
  title: 'एक भाई लाएँ',
  offer: 'हमारी फ़ीस का, आपके दोस्तों के हर सौदे पर, {months} महीने तक। USDT में, आपके अपने वॉलेट में।',
  soon: {
    title: 'अभी खुला नहीं है',
    body: 'यहाँ आपको भेजने के लिए अपना लिंक मिलेगा, और दोस्तों के हर सौदे पर हमारी फ़ीस का एक हिस्सा।',
    earn: 'हर पूरे सौदे पर हमारी फ़ीस का एक हिस्सा आपका, USDT में।',
    says: { led: 'जल्दी आ रहा है', line: 'आपके सौदे पहले जैसे चलते रहेंगे। खुलते ही यह पर्ची भर जाएगी।' },
  },
  stub: { over: 'आपका लिंक', whatsapp: 'WhatsApp पर भेजें', telegram: 'Telegram', other: 'दूसरा ऐप', copy: 'कॉपी', copied: 'हो गया' },
  message: 'मेरे USDT के सौदे INRP2P पर होते हैं। रुपये विक्रेता के बैंक में पहुँचने तक USDT भाई के पास रहते हैं। मेरे लिंक से खाता खोलो:',
  came: {
    title: 'इससे क्या मिला',
    from: { one: 'एक व्यक्ति और {deals} से मिले', many: '{people} लोगों और {deals} से मिले', none: 'अभी किसी का सौदा पूरा नहीं हुआ। पहले सौदे से ही गिनती शुरू होगी।' },
    ready: 'निकाल सकते हैं',
    withdraw: '{wallet} में निकालें',
    asking: 'भेज रहे हैं',
    asked: '{amount} USDT {wallet} के लिए निकल चुके हैं।',
    onWay: '{amount} USDT आपके पास आ रहे हैं।',
    noWallet: 'TRC20 वॉलेट जोड़ें, फिर इन्हें निकाल सकते हैं।',
    addWallet: 'वॉलेट जोड़ें',
    min: '{amount} USDT होने पर निकाल सकते हैं।',
  },
  people: { title: 'कौन आया', none: 'अभी कोई सौदा नहीं', one: 'एक सौदा', many: '{count} सौदे', until: '{date} तक गिनती' },
  payouts: { title: 'आपको भेजे गए', sent: 'भेज दिए', onWay: 'आ रहे हैं' },
  how: {
    title: 'यह ऐसे चलता है',
    lines: [
      ['अपना लिंक भेजें', 'WhatsApp पर, Telegram पर, जो भी USDT बेचता या ख़रीदता हो।'],
      ['वे खाता खोलेंगे', 'आपके लिंक से, सौदा करने के लिए या अपना डेस्क चलाने के लिए।'],
      ['सौदा उनका, कमाई आपकी', 'हर पूरे सौदे पर हमारी फ़ीस का {pct} आपका, {months} महीने तक।'],
    ],
  },
  says: {
    none: { led: 'किसे जानते हैं आप?', line: 'USDT बेचने वाले किसी दोस्त को एक मैसेज। वहाँ से आगे मैं सँभाल लूँगा।' },
    torn: { led: 'एक और?', line: 'यह लिंक ख़त्म नहीं होता। इससे खाता खोलने वाला हर कोई गिना जाता है।' },
    some: { led: 'अच्छे लोग हैं', line: 'आप जिसे भी लाते हैं, उसका ध्यान मैं आपकी तरह रखता हूँ। एक और को भेजिए।' },
  },
};

const hg: InviteWords = {
  title: 'Ek bhai laayein',
  offer: 'hamari fees ka, aapke doston ki har deal par, {months} mahine tak. USDT mein, aapke apne wallet mein.',
  soon: {
    title: 'Abhi khula nahi hai',
    body: 'Yahan aapko bhejne ke liye apna link milega, aur doston ki har deal par hamari fees ka ek hissa.',
    earn: 'Har poori deal par hamari fees ka ek hissa aapka, USDT mein.',
    says: { led: 'JALDI AA RAHA HAI', line: 'Aapki deals pehle jaisi chalti rahengi. Khulte hi yeh parchi bhar jayegi.' },
  },
  stub: { over: 'Aapka link', whatsapp: 'WhatsApp par bhejein', telegram: 'Telegram', other: 'Doosra app', copy: 'Copy', copied: 'Copy hua' },
  message: 'Mere USDT ke deals INRP2P par hote hain. Rupaye seller ke bank mein pahunchne tak USDT Bhai ke paas rehte hain. Mere link se account kholo:',
  came: {
    title: 'Isse kya mila',
    from: { one: 'ek vyakti aur {deals} se mile', many: '{people} logon aur {deals} se mile', none: 'Abhi kisi ki deal poori nahi hui. Pehli deal se hi ginti shuru hogi.' },
    ready: 'Nikal sakte hain',
    withdraw: '{wallet} mein nikaalein',
    asking: 'Bhej rahe hain',
    asked: '{amount} USDT {wallet} ke liye nikal chuke hain.',
    onWay: '{amount} USDT aapke paas aa rahe hain.',
    noWallet: 'TRC20 wallet jodein, phir inhe nikal sakte hain.',
    addWallet: 'Wallet jodein',
    min: '{amount} USDT hone par nikal sakte hain.',
  },
  people: { title: 'Kaun aaya', none: 'abhi koi deal nahi', one: 'ek deal', many: '{count} deals', until: '{date} tak ginti' },
  payouts: { title: 'Aapko bheje gaye', sent: 'Bhej diye', onWay: 'Aa rahe hain' },
  how: {
    title: 'Yeh aise chalta hai',
    lines: [
      ['Apna link bhejein', 'WhatsApp par, Telegram par, jo bhi USDT bechta ya kharidta ho.'],
      ['Woh account kholenge', 'Aapke link se, deal karne ke liye ya apna desk chalane ke liye.'],
      ['Deal unki, kamai aapki', 'Har poori deal par hamari fees ka {pct} aapka, {months} mahine tak.'],
    ],
  },
  says: {
    none: { led: 'KISE JAANTE HAIN AAP?', line: 'USDT bechne wale kisi dost ko ek message. Wahan se aage main sambhal loonga.' },
    torn: { led: 'EK AUR?', line: 'Yeh link khatam nahi hota. Isse account kholne wala har koi gina jaata hai.' },
    some: { led: 'ACHHE LOG HAIN', line: 'Aap jise bhi laate hain, uska dhyaan main aapki tarah rakhta hoon. Ek aur ko bhejiye.' },
  },
};

export const INVITE_WORDS: Record<Lang, InviteWords> = { en, hi, hg };
