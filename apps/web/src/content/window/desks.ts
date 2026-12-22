import type { Lang } from '../../i18n/lang.ts';

/** A title and the line under it. */
type Pair = readonly [string, string];

/**
 * What a client reads at a trader's own window (ADR 0020): the row of the traders it deals with, and a deal with one of
 * them. `{name}` is the trader's. The slip itself speaks the exchange's words (`exchange.ts`).
 */
export interface DeskWords {
  readonly page: string;
  readonly none: Pair;
  /** The two prices of a window, from the client's side of the counter. */
  readonly sellAt: string;
  readonly buyAt: string;
  readonly off: string;
  readonly deals: string;
  readonly deal: string;
  readonly running: string;
  readonly since: string;
  /** Painted on the shutter. */
  readonly shut: string;
  readonly closed: string;
  readonly refuses: string;
  readonly open: string;
  readonly look: string;
  readonly form: {
    /** The slip's own name, for a reader. */
    readonly title: string;
    readonly each: string;
    readonly limits: string;
    readonly small: string;
    readonly large: string;
    readonly tiny: string;
    readonly check: string;
    readonly go: string;
    readonly asking: string;
    readonly under: string;
  };
  readonly held: {
    readonly title: string;
    readonly change: string;
    readonly ran: string;
    readonly ranLine: string;
    readonly again: string;
  };
  readonly blocked: Pair;
  readonly shutter: Pair;
  readonly noPrices: Pair;
  readonly bhai: string;
  readonly yours: string;
}

const en: DeskWords = {
  page: 'Desks',
  none: ['No desks yet', 'A trader’s window appears here the first time you ask it for a price, or take a deal it sent you.'],
  sellAt: 'You sell at',
  buyAt: 'You buy at',
  off: 'not today',
  deals: '{n} deals, {usdt} USDT',
  deal: '1 deal, {usdt} USDT',
  running: '{n} running',
  since: 'You came here on {date}',
  shut: 'CLOSED',
  closed: 'Closed just now',
  refuses: 'Not dealing with your account',
  open: 'Get a firm price',
  look: 'Look in',
  form: {
    title: 'Your deal with {name}',
    each: '₹{rate} each',
    limits: '{min} to {max} USDT a deal',
    small: 'The smallest deal here is {min} USDT.',
    large: 'The largest deal with you here is {max} USDT.',
    tiny: 'That is too little for a deal.',
    check: 'Check the amount.',
    go: 'Get a firm price',
    asking: 'Asking {name}',
    under: 'Held for a minute. Nothing moves until you say yes.',
  },
  held: {
    title: 'This price is held for you',
    change: 'Change the amount',
    ran: 'That price ran out',
    ranLine: '₹{rate} was held until {time}. The next one is a tap away.',
    again: 'Get a new price',
  },
  blocked: ['{name} is not dealing with your account', 'What you already did together stays in your Passbook.'],
  shutter: ['{name} is closed just now', 'The shutter goes up when they are back. Bhai’s own window is open.'],
  noPrices: ['No prices here just now', '{name} sets them through the day. Bhai’s own window is open.'],
  bhai: 'Go to Bhai’s window',
  yours: 'Your deals here',
};

const hi: DeskWords = {
  page: 'डेस्क',
  none: ['अभी कोई डेस्क नहीं', 'जब आप किसी ट्रेडर से पहली बार भाव पूछेंगे या उसका भेजा सौदा लेंगे, उसकी खिड़की यहाँ दिखेगी।'],
  sellAt: 'आप बेचेंगे',
  buyAt: 'आप ख़रीदेंगे',
  off: 'आज नहीं',
  deals: '{n} सौदे, {usdt} USDT',
  deal: '1 सौदा, {usdt} USDT',
  running: '{n} चालू',
  since: 'आप यहाँ {date} को आए थे',
  shut: 'बंद',
  closed: 'अभी बंद है',
  refuses: 'आपके खाते से सौदा नहीं करता',
  open: 'पक्का भाव लें',
  look: 'अंदर देखें',
  form: {
    title: '{name} के साथ आपका सौदा',
    each: '₹{rate} का भाव',
    limits: 'एक सौदा {min} से {max} USDT',
    small: 'यहाँ सबसे छोटा सौदा {min} USDT का है।',
    large: 'आपके साथ यहाँ सबसे बड़ा सौदा {max} USDT का है।',
    tiny: 'सौदे के लिए यह बहुत कम है।',
    check: 'रक़म फिर से देखें।',
    go: 'पक्का भाव लें',
    asking: '{name} से पूछ रहे हैं',
    under: 'भाव एक मिनट आपके लिए रुकता है। आपकी हाँ के बिना कुछ नहीं जाता।',
  },
  held: {
    title: 'यह भाव आपके लिए रुका है',
    change: 'रक़म बदलें',
    ran: 'उस भाव का समय निकल गया',
    ranLine: '₹{rate} का भाव {time} तक था। नया भाव एक टैप पर है।',
    again: 'नया भाव लें',
  },
  blocked: ['{name} आपके खाते से सौदा नहीं करता', 'आपके पुराने सौदे आपकी पासबुक में रहेंगे।'],
  shutter: ['{name} अभी बंद है', 'लौटते ही शटर उठेगा। भाई की अपनी खिड़की खुली है।'],
  noPrices: ['यहाँ अभी भाव नहीं हैं', '{name} दिन में भाव लगाता रहता है। भाई की अपनी खिड़की खुली है।'],
  bhai: 'भाई की खिड़की पर जाएँ',
  yours: 'यहाँ आपके सौदे',
};

const hg: DeskWords = {
  page: 'Desks',
  none: ['Abhi koi desk nahi', 'Jab aap kisi trader se pehli baar price poochenge ya uski bheji deal lenge, uski khidki yahan dikhegi.'],
  sellAt: 'Aap bechenge',
  buyAt: 'Aap kharidenge',
  off: 'aaj nahi',
  deals: '{n} deals, {usdt} USDT',
  deal: '1 deal, {usdt} USDT',
  running: '{n} chaalu',
  since: 'Aap yahan {date} ko aaye the',
  shut: 'BAND',
  closed: 'Abhi band hai',
  refuses: 'Aapke account se deal nahi karta',
  open: 'Pakka price lein',
  look: 'Andar dekhein',
  form: {
    title: '{name} ke saath aapki deal',
    each: '₹{rate} ka price',
    limits: 'ek deal {min} se {max} USDT',
    small: 'Yahan sabse chhoti deal {min} USDT ki hai.',
    large: 'Aapke saath yahan sabse badi deal {max} USDT ki hai.',
    tiny: 'Deal ke liye yeh bahut kam hai.',
    check: 'Amount phir se dekhein.',
    go: 'Pakka price lein',
    asking: '{name} se pooch rahe hain',
    under: 'Price ek minute aapke liye rukta hai. Aapki haan ke bina kuch nahi jaata.',
  },
  held: {
    title: 'Yeh price aapke liye ruka hai',
    change: 'Amount badlein',
    ran: 'Us price ka time nikal gaya',
    ranLine: '₹{rate} ka price {time} tak tha. Naya price ek tap par hai.',
    again: 'Naya price lein',
  },
  blocked: ['{name} aapke account se deal nahi karta', 'Aapki purani deals aapki Passbook mein rahengi.'],
  shutter: ['{name} abhi band hai', 'Lautte hi shutter uthega. Bhai ki apni khidki khuli hai.'],
  noPrices: ['Yahan abhi price nahi hain', '{name} din mein price lagata rehta hai. Bhai ki apni khidki khuli hai.'],
  bhai: 'Bhai ki khidki par jaayein',
  yours: 'Yahan aapki deals',
};

export const DESK_WORDS: Record<Lang, DeskWords> = { en, hi, hg };
