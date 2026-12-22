import type { Lang } from '../../i18n/lang.ts';
import type { Says, Sides } from './exchange.ts';

/**
 * A trader's order until its deal opens, and the other orders beside it (DECISIONS D-47); from then on the deal's own
 * slip speaks (`deal.ts`). `buy` and `sell` are the trader's own side.
 */
export interface OrderWords {
  readonly page: Sides;
  /** The board over the wall: whose rate it is. */
  readonly price: string;
  /** Under the amount: what it is against. */
  readonly against: Sides;
  readonly now: string;
  readonly then: string;
  readonly offer: {
    readonly says: Says;
    readonly title: Sides;
    readonly sum: Sides;
    readonly left: string;
    readonly up: string;
    readonly how: Sides;
    readonly by: Sides;
    readonly receive: string;
    /** Who moves first: USDT is always locked before a rupee is sent. */
    readonly first: Sides;
    readonly answer: string;
    readonly cannot: string;
    readonly accept: string;
    readonly accepting: string;
    readonly decline: string;
    readonly keep: string;
    readonly sure: string;
  };
  readonly held: {
    readonly says: Says;
    readonly title: string;
    readonly took: string;
    readonly confirming: string;
    readonly until: string;
    readonly next: Sides;
    readonly nothing: string;
    readonly free: string;
  };
  readonly over: {
    readonly says: Says;
    readonly title: string;
    readonly plain: string;
    readonly note: string;
    /** Why it closed, by the reason the order was closed with (`CloseReason`), and by the trader's own no. */
    readonly why: {
      readonly DECLINED: string;
      readonly TRADER_OFFLINE: string;
      readonly TRADER_PAUSED: string;
      readonly ASSIGNMENTS_DISABLED: string;
      readonly RATE_CHANGED: string;
      readonly REQUEST_CLOSED: string;
      readonly HOLD_ENDED: string;
      readonly OFFER_EXPIRED: string;
      readonly DESK_RELEASED: string;
      readonly TRADE_CANCELLED: string;
    };
  };
  readonly others: { readonly title: string; readonly all: string; readonly kind: Sides };
  readonly step: OrderSteps;
}

/** What happens next on an order, on one line of a list. */
export interface OrderSteps {
  readonly offer: string;
  readonly held: string;
  readonly paying: string;
  readonly locking: string;
  readonly waiting: string;
  readonly send: string;
  readonly sendOwn: Sides;
  /** The buyer says they paid: the rupees are the trader's to look for in its own bank. */
  readonly look: string;
  readonly confirming: string;
  readonly checking: Sides;
  readonly review: string;
  /** Nobody paid in time: the USDT the trader was buying goes back to its seller. */
  readonly refund: string;
  readonly releasing: string;
  readonly sending: Sides;
  readonly last: string;
  readonly done: string;
  readonly closed: string;
}

/** The trader's home and book, which are in English, print their lines from here. */
export const ORDER_STEPS: OrderSteps = {
  offer: 'Accept or decline',
  held: 'Held while the trade is confirmed',
  paying: 'The buyer is paying {inr}',
  locking: 'The seller is sending USDT',
  waiting: 'Waiting for the other side’s funds',
  send: 'Send {sum}',
  sendOwn: { buy: 'Send your rupees', sell: 'Send your USDT' },
  look: 'Look for {inr} in your bank',
  confirming: 'The seller is confirming your {inr}',
  checking: { buy: 'Your payment is being checked', sell: 'TRON is confirming your USDT' },
  review: 'INRP2P is looking into it',
  refund: 'Their USDT is going back',
  releasing: 'USDT is on its way to your wallet',
  sending: { buy: 'INRP2P is sending your USDT', sell: 'INRP2P is sending your rupees' },
  last: 'INRP2P’s payment is being confirmed',
  done: 'Completed',
  closed: 'Closed',
};

const en: OrderWords = {
  page: { sell: 'Sell {usdt} USDT', buy: 'Buy {usdt} USDT' },
  price: 'Your price',
  against: { sell: 'for your {usdt} USDT, at your price', buy: 'for {inr}, at your price' },
  now: 'now',
  then: 'then',
  offer: {
    says: { led: 'YOUR CALL', line: 'It is at your own price. Take it, and the USDT is locked before a rupee moves.' },
    title: { sell: 'New order: they buy', buy: 'New order: they sell' },
    sum: { sell: 'You receive {inr}, at your {rate}', buy: 'You pay {inr}, at your {rate}' },
    left: '{time} left',
    up: 'Its time is up',
    how: { sell: 'You send', buy: 'You pay by' },
    by: { sell: 'USDT on TRC20', buy: 'bank transfer' },
    receive: 'You receive at',
    first: {
      sell: 'Your USDT is locked at an address for this deal alone. Then they pay your bank.',
      buy: 'You pay only once their USDT is locked. Bhai tells you when.',
    },
    answer: 'Answer by {time}.',
    cannot: 'Someone with the right to trade for this account answers this order.',
    accept: 'Accept',
    accepting: 'Accepting…',
    decline: 'Decline',
    keep: 'Keep it',
    sure: 'Yes, decline',
  },
  held: {
    says: { led: 'HOLD ON', line: 'The other side is answering. I write to you the moment it is your turn.' },
    title: 'Held for the other side',
    took: 'You took the order',
    confirming: 'The other side is confirming the deal',
    until: 'until {time} at the latest',
    next: { sell: 'you lock your USDT, and they pay', buy: 'their USDT is locked, and you pay' },
    nothing: 'Nothing to send yet',
    free: 'If they do not confirm in time, your money is free again.',
  },
  over: {
    says: { led: 'CLOSED', line: 'Nothing of yours moved on this order.' },
    title: 'This order is closed',
    plain: 'It did not go through.',
    note: 'Nothing is held for it. New orders keep coming at your prices.',
    why: {
      DECLINED: 'You declined it.',
      TRADER_OFFLINE: 'You went offline before you answered.',
      TRADER_PAUSED: 'Your trader account was paused.',
      ASSIGNMENTS_DISABLED: 'INRP2P paused new orders.',
      RATE_CHANGED: 'You changed your price, so the order at the old one was taken back.',
      REQUEST_CLOSED: 'The other side no longer needs it.',
      HOLD_ENDED: 'The other side did not confirm in time.',
      OFFER_EXPIRED: 'Its time ran out before you took it.',
      DESK_RELEASED: 'INRP2P let it go.',
      TRADE_CANCELLED: 'The deal was cancelled before it was your turn.',
    },
  },
  others: { title: 'Other orders', all: 'All orders', kind: { sell: 'Sell {usdt}', buy: 'Buy {usdt}' } },
  step: ORDER_STEPS,
};

const hi: OrderWords = {
  page: { sell: '{usdt} USDT बेचें', buy: '{usdt} USDT ख़रीदें' },
  price: 'आपका भाव',
  against: { sell: 'आपके {usdt} USDT के बदले, आपके भाव पर', buy: '{inr} के बदले, आपके भाव पर' },
  now: 'अभी',
  then: 'फिर',
  offer: {
    says: { led: 'आपका फ़ैसला', line: 'भाव आपका अपना है। ऑर्डर लें, तो एक रुपया चलने से पहले USDT लॉक होंगे।' },
    title: { sell: 'नया ऑर्डर: वे ख़रीदना चाहते हैं', buy: 'नया ऑर्डर: वे बेचना चाहते हैं' },
    sum: { sell: 'आपको {inr} मिलेंगे, आपके {rate} के भाव पर', buy: 'आप {inr} देंगे, आपके {rate} के भाव पर' },
    left: '{time} बाक़ी',
    up: 'समय निकल गया',
    how: { sell: 'आप भेजेंगे', buy: 'कैसे देंगे' },
    by: { sell: 'TRC20 पर USDT', buy: 'बैंक ट्रांसफ़र से' },
    receive: 'आपको मिलेगा',
    first: {
      sell: 'आपके USDT सिर्फ़ इसी सौदे के पते में लॉक होते हैं। उसके बाद ही वे आपके बैंक में पैसे भेजते हैं।',
      buy: 'उनके USDT लॉक होने के बाद ही आप पैसे देंगे। कब देने हैं, भाई बता देगा।',
    },
    answer: '{time} तक जवाब दें।',
    cannot: 'इस ऑर्डर का जवाब वही दे सकता है जिसे इस खाते से सौदा करने का अधिकार है।',
    accept: 'ऑर्डर लें',
    accepting: 'ले रहे हैं…',
    decline: 'मना करें',
    keep: 'रहने दें',
    sure: 'हाँ, मना करें',
  },
  held: {
    says: { led: 'ज़रा रुकें', line: 'दूसरी तरफ़ से जवाब आ रहा है। आपकी बारी आते ही मैं आपको लिखूँगा।' },
    title: 'दूसरी तरफ़ के जवाब का इंतज़ार',
    took: 'आपने ऑर्डर लिया',
    confirming: 'दूसरी तरफ़ सौदा पक्का कर रही है',
    until: 'ज़्यादा से ज़्यादा {time} तक',
    next: { sell: 'आप USDT लॉक करेंगे, फिर वे पैसे देंगे', buy: 'उनके USDT लॉक होंगे, फिर आप पैसे देंगे' },
    nothing: 'अभी कुछ भेजना नहीं है',
    free: 'समय पर पक्का न करें, तो आपकी रकम फिर खुल जाती है।',
  },
  over: {
    says: { led: 'ऑर्डर बंद', line: 'इस ऑर्डर में आपका कुछ भी नहीं गया।' },
    title: 'यह ऑर्डर बंद हो गया',
    plain: 'यह पूरा नहीं हुआ।',
    note: 'इसके लिए अब कुछ रोका नहीं है। आपके भाव पर नए ऑर्डर आते रहेंगे।',
    why: {
      DECLINED: 'आपने मना किया।',
      TRADER_OFFLINE: 'जवाब देने से पहले आप ऑफ़लाइन हो गए।',
      TRADER_PAUSED: 'आपका ट्रेडर खाता रोका गया था।',
      ASSIGNMENTS_DISABLED: 'INRP2P ने नए ऑर्डर रोके थे।',
      RATE_CHANGED: 'आपने भाव बदला, इसलिए पुराने भाव का ऑर्डर वापस ले लिया गया।',
      REQUEST_CLOSED: 'दूसरी तरफ़ को अब इसकी ज़रूरत नहीं है।',
      HOLD_ENDED: 'दूसरी तरफ़ ने समय पर पक्का नहीं किया।',
      OFFER_EXPIRED: 'आपके लेने से पहले इसका समय निकल गया।',
      DESK_RELEASED: 'INRP2P ने इसे छोड़ दिया।',
      TRADE_CANCELLED: 'आपकी बारी आने से पहले सौदा रद्द हो गया।',
    },
  },
  others: { title: 'बाक़ी ऑर्डर', all: 'सारे ऑर्डर', kind: { sell: 'बिक्री {usdt}', buy: 'ख़रीद {usdt}' } },
  step: {
    offer: 'लें या मना करें',
    held: 'सौदा पक्का हो रहा है',
    paying: 'ख़रीदार {inr} भेज रहा है',
    locking: 'विक्रेता USDT भेज रहा है',
    waiting: 'दूसरी तरफ़ की रकम का इंतज़ार',
    send: '{sum} भेजें',
    sendOwn: { buy: 'अपने रुपये भेजें', sell: 'अपने USDT भेजें' },
    look: 'अपने बैंक में {inr} देखें',
    confirming: 'विक्रेता आपके {inr} देख रहा है',
    checking: { buy: 'आपका पेमेंट जाँचा जा रहा है', sell: 'TRON आपके USDT की पुष्टि कर रहा है' },
    review: 'INRP2P इसे देख रहा है',
    refund: 'उनके USDT वापस जा रहे हैं',
    releasing: 'USDT आपके वॉलेट में आ रहे हैं',
    sending: { buy: 'INRP2P आपके USDT भेज रहा है', sell: 'INRP2P आपके रुपये भेज रहा है' },
    last: 'INRP2P के पेमेंट की पुष्टि हो रही है',
    done: 'पूरा हुआ',
    closed: 'बंद',
  },
};

const hg: OrderWords = {
  page: { sell: '{usdt} USDT bechein', buy: '{usdt} USDT kharidein' },
  price: 'Aapka rate',
  against: { sell: 'aapke {usdt} USDT ke badle, aapke rate par', buy: '{inr} ke badle, aapke rate par' },
  now: 'abhi',
  then: 'phir',
  offer: {
    says: { led: 'AAPKA FAISLA', line: 'Rate aapka apna hai. Order lein, toh ek rupaya chalne se pehle USDT lock honge.' },
    title: { sell: 'Naya order: woh kharidenge', buy: 'Naya order: woh bechenge' },
    sum: { sell: 'Aapko {inr} milenge, aapke {rate} ke rate par', buy: 'Aap {inr} denge, aapke {rate} ke rate par' },
    left: '{time} baaki',
    up: 'Time nikal gaya',
    how: { sell: 'Aap bhejenge', buy: 'Kaise denge' },
    by: { sell: 'TRC20 par USDT', buy: 'bank transfer se' },
    receive: 'Aapko milega',
    first: {
      sell: 'Aapke USDT sirf isi deal ke address mein lock hote hain. Uske baad hi woh aapke bank mein paise bhejte hain.',
      buy: 'Unke USDT lock hone ke baad hi aap paise denge. Kab dene hain, Bhai bata dega.',
    },
    answer: '{time} tak jawab dein.',
    cannot: 'Is order ka jawab wahi de sakta hai jise is account se deal karne ka haq hai.',
    accept: 'Order lein',
    accepting: 'Le rahe hain…',
    decline: 'Chhodein',
    keep: 'Rehne dein',
    sure: 'Haan, chhodein',
  },
  held: {
    says: { led: 'ZARA RUKIYE', line: 'Doosri taraf se jawab aa raha hai. Aapki baari aate hi main aapko likhunga.' },
    title: 'Doosri taraf ke jawab ka wait',
    took: 'Aapne order liya',
    confirming: 'Doosri taraf deal pakki kar rahi hai',
    until: 'zyada se zyada {time} tak',
    next: { sell: 'aap USDT lock karenge, phir woh paise denge', buy: 'unke USDT lock honge, phir aap paise denge' },
    nothing: 'Abhi kuch bhejna nahi hai',
    free: 'Time par pakka na karein, toh aapka amount phir khul jata hai.',
  },
  over: {
    says: { led: 'ORDER BAND', line: 'Is order mein aapka kuch bhi nahi gaya.' },
    title: 'Yeh order band ho gaya',
    plain: 'Yeh poora nahi hua.',
    note: 'Iske liye ab kuch roka nahi hai. Aapke rate par naye orders aate rahenge.',
    why: {
      DECLINED: 'Aapne mana kiya.',
      TRADER_OFFLINE: 'Jawab dene se pehle aap offline ho gaye.',
      TRADER_PAUSED: 'Aapka trader account pause hua tha.',
      ASSIGNMENTS_DISABLED: 'INRP2P ne naye orders roke the.',
      RATE_CHANGED: 'Aapne rate badla, isliye purane rate ka order wapas le liya gaya.',
      REQUEST_CLOSED: 'Doosri taraf ko ab iski zaroorat nahi hai.',
      HOLD_ENDED: 'Doosri taraf ne time par pakka nahi kiya.',
      OFFER_EXPIRED: 'Aapke lene se pehle iska time nikal gaya.',
      DESK_RELEASED: 'INRP2P ne ise chhod diya.',
      TRADE_CANCELLED: 'Aapki baari aane se pehle deal cancel ho gayi.',
    },
  },
  others: { title: 'Baaki orders', all: 'Saare orders', kind: { sell: 'Bikri {usdt}', buy: 'Kharid {usdt}' } },
  step: {
    offer: 'Lein ya chhodein',
    held: 'Deal pakki ho rahi hai',
    paying: 'Buyer {inr} bhej raha hai',
    locking: 'Seller USDT bhej raha hai',
    waiting: 'Doosri taraf ke amount ka wait',
    send: '{sum} bhejein',
    sendOwn: { buy: 'Apne rupaye bhejein', sell: 'Apne USDT bhejein' },
    look: 'Apne bank mein {inr} dekhein',
    confirming: 'Seller aapke {inr} check kar raha hai',
    checking: { buy: 'Aapka payment check ho raha hai', sell: 'TRON aapke USDT confirm kar raha hai' },
    review: 'INRP2P ise dekh raha hai',
    refund: 'Unke USDT wapas ja rahe hain',
    releasing: 'USDT aapke wallet mein aa rahe hain',
    sending: { buy: 'INRP2P aapke USDT bhej raha hai', sell: 'INRP2P aapke rupaye bhej raha hai' },
    last: 'INRP2P ka payment confirm ho raha hai',
    done: 'Poora hua',
    closed: 'Band',
  },
};

export const ORDER_WORDS: Record<Lang, OrderWords> = { en, hi, hg };
