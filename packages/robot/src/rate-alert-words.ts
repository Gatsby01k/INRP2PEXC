import { type Direction, Money, type RateAlertAsk, type RateAlertLang, RATE_ALERTS_PER_CHAT, RATE_ALERT_DAYS, groupRupees, ratePriceWords } from '@inrp2p/kernel';
import { type TelegramCard, linkButton, productLink } from '@inrp2p/notifications';
import { inrWords, usdtWords } from './format.ts';

/**
 * What Bhai says about a rate alert (ADR 0056), in the language it was asked in: English, Hindi, or Hinglish. Every rate
 * here is the market's and is said with "about": his own price exists only inside a deal, and each card says so.
 */
type Say = (value: string) => string;
type SayTwo = (a: string, b: string) => string;

interface Words {
  /** The alert is written down: the price it waits for. */
  readonly kept: Say;
  readonly now: Say;
  /** What the deal on the slip comes to at the price waited for. */
  readonly keptSum: (price: string, given: string, other: string) => string;
  readonly keptText: string;
  /** One more than a chat keeps: the price of the one that gave way. */
  readonly dropped: Say;
  readonly ends: string;
  readonly sellNow: string;
  readonly buyNow: string;
  /** The market has the price already when it is asked for. */
  readonly there: Say;
  readonly thereText: Say;
  /** The message itself. */
  readonly reached: Say;
  readonly sum: SayTwo;
  readonly reachedText: Say;
  readonly once: string;
  readonly sell: string;
  readonly buy: string;
  readonly sellAmount: Say;
  readonly buyAmount: Say;
  readonly sellFor: Say;
  readonly buyFor: Say;
  readonly stopped: string;
  readonly stoppedText: string;
  /** The alert could not be written down: said, so that nobody waits for a message that will not come. */
  readonly failed: string;
}

const WORDS: Readonly<Record<RateAlertLang, Words>> = {
  en: {
    kept: (price) => `Okay. I’ll write when 1 USDT is ${price}`,
    now: (rate) => `Now it is about ${rate}`,
    keptSum: (price, given, other) => `At ${price}, ${given} is about ${other}`,
    keptText: 'One message, once, when India’s market gets there. It is the market’s rate: I hold your exact price before you agree to anything.',
    dropped: (price) => `I keep ${RATE_ALERTS_PER_CHAT} alerts at a time, so the one at ${price} is off.`,
    ends: `Not there in ${RATE_ALERT_DAYS} days? It ends by itself. /stop ends it now.`,
    sellNow: 'Sell now',
    buyNow: 'Buy now',
    there: (rate) => `It is there already: 1 USDT is about ${rate}`,
    thereText: (price) => `You asked for ${price}, so there is nothing to wait for. I hold your exact price before you agree to anything.`,
    reached: (rate) => `Your price is here: 1 USDT is about ${rate}`,
    sum: (given, other) => `${given} is about ${other}`,
    reachedText: (price) => `You asked me to write at ${price}. The market’s rate moves, so I hold your exact price before you agree to anything.`,
    once: 'That was the one message you asked for.',
    sell: 'Sell USDT',
    buy: 'Buy USDT',
    sellAmount: (usdt) => `Sell ${usdt}`,
    buyAmount: (usdt) => `Buy ${usdt}`,
    sellFor: (inr) => `Sell USDT for ${inr}`,
    buyFor: (inr) => `Buy USDT for ${inr}`,
    stopped: 'Okay, no more price alerts',
    stoppedText: 'I won’t write to you about the rate. You can ask again on the site any time.',
    failed: 'I could not write that down just now. Open the link again in a minute.',
  },
  hi: {
    kept: (price) => `ठीक है। 1 USDT ${price} होते ही लिखूँगा`,
    now: (rate) => `अभी लगभग ${rate}`,
    keptSum: (price, given, other) => `${price} पर ${given} के लगभग ${other}`,
    keptText: 'बस एक मैसेज, जब भारत का बाज़ार वहाँ पहुँचेगा। यह बाज़ार का भाव है: आपके हाँ कहने से पहले मैं पक्का भाव रोककर रखता हूँ।',
    dropped: (price) => `एक साथ ${RATE_ALERTS_PER_CHAT} अलर्ट रखता हूँ, इसलिए ${price} वाला बंद कर दिया।`,
    ends: `${RATE_ALERT_DAYS} दिन में न पहुँचे, तो अपने आप बंद हो जाएगा। अभी बंद करना हो, तो /stop`,
    sellNow: 'अभी बेचें',
    buyNow: 'अभी ख़रीदें',
    there: (rate) => `भाव आ चुका है: 1 USDT लगभग ${rate}`,
    thereText: (price) => `आपने ${price} कहा था, अब रुकने की ज़रूरत नहीं। आपके हाँ कहने से पहले मैं पक्का भाव रोककर रखता हूँ।`,
    reached: (rate) => `आपका भाव आ गया: 1 USDT लगभग ${rate}`,
    sum: (given, other) => `${given} के लगभग ${other}`,
    reachedText: (price) => `आपने कहा था कि ${price} पर बताऊँ। बाज़ार का भाव बदलता रहता है, इसलिए आपके हाँ कहने से पहले मैं पक्का भाव रोककर रखता हूँ।`,
    once: 'आपने यही एक मैसेज माँगा था।',
    sell: 'USDT बेचें',
    buy: 'USDT ख़रीदें',
    sellAmount: (usdt) => `${usdt} बेचें`,
    buyAmount: (usdt) => `${usdt} ख़रीदें`,
    sellFor: (inr) => `${inr} के USDT बेचें`,
    buyFor: (inr) => `${inr} के USDT ख़रीदें`,
    stopped: 'ठीक है, भाव के मैसेज बंद',
    stoppedText: 'अब भाव के बारे में नहीं लिखूँगा। जब चाहें, साइट पर फिर से कह सकते हैं।',
    failed: 'अभी यह लिख नहीं पाया। एक मिनट बाद लिंक फिर से खोलें।',
  },
  hg: {
    kept: (price) => `Theek hai. 1 USDT ${price} hote hi likhunga`,
    now: (rate) => `Abhi lagbhag ${rate}`,
    keptSum: (price, given, other) => `${price} par ${given} ke lagbhag ${other}`,
    keptText: 'Bas ek message, jab India ka market wahan pahunchega. Yeh market ka rate hai: aapke haan kehne se pehle main pakka rate rok kar rakhta hoon.',
    dropped: (price) => `Ek saath ${RATE_ALERTS_PER_CHAT} alert rakhta hoon, isliye ${price} wala band kar diya.`,
    ends: `${RATE_ALERT_DAYS} din mein na pahunche, toh apne aap band ho jaayega. Abhi band karna ho, toh /stop`,
    sellNow: 'Abhi bechein',
    buyNow: 'Abhi kharidein',
    there: (rate) => `Rate aa chuka hai: 1 USDT lagbhag ${rate}`,
    thereText: (price) => `Aapne ${price} kaha tha, ab rukne ki zaroorat nahi. Aapke haan kehne se pehle main pakka rate rok kar rakhta hoon.`,
    reached: (rate) => `Aapka rate aa gaya: 1 USDT lagbhag ${rate}`,
    sum: (given, other) => `${given} ke lagbhag ${other}`,
    reachedText: (price) => `Aapne kaha tha ki ${price} par bataun. Market ka rate badalta rehta hai, isliye aapke haan kehne se pehle main pakka rate rok kar rakhta hoon.`,
    once: 'Aapne yahi ek message maanga tha.',
    sell: 'USDT bechein',
    buy: 'USDT kharidein',
    sellAmount: (usdt) => `${usdt} bechein`,
    buyAmount: (usdt) => `${usdt} kharidein`,
    sellFor: (inr) => `${inr} ke USDT bechein`,
    buyFor: (inr) => `${inr} ke USDT kharidein`,
    stopped: 'Theek hai, rate ke message band',
    stoppedText: 'Ab rate ke baare mein nahi likhunga. Jab chahein, site par phir se keh sakte hain.',
    failed: 'Abhi yeh likh nahi paaya. Ek minute baad link phir se kholein.',
  },
};

const price = (micro: bigint): string => `₹${ratePriceWords(micro)}`;
/** The market's rate to the paisa, never better than it is: cut for somebody selling, rounded up for somebody buying. */
const marketPrice = (direction: Direction, micro: bigint): string => price(direction === 'SELL_USDT' ? micro : micro + 9_999n);

type Amount = NonNullable<RateAlertAsk['amount']>;
const amountWords = (a: Amount): string => (a.currency === 'USDT' ? usdtWords : inrWords)(Money.ofMinor(a.minor, a.currency).toDecimalString());

/** About what an amount comes to at a rate, as the site's own slip rounds it: the nearest rupee, or USDT to the cent. */
function otherSide(a: Amount, micro: bigint): string | null {
  if (a.currency === 'USDT') {
    const rupees = (a.minor * micro + 500_000_000_000n) / 1_000_000_000_000n;
    return rupees > 0n ? `₹${groupRupees(rupees.toString())}` : null;
  }
  const cents = (a.minor * 1_000_000n + micro / 2n) / micro;
  return cents > 0n ? usdtWords(Money.ofMinor(cents * 10_000n, 'USDT').toDecimalString()) : null;
}

/** The Exchange with that deal on its slip, in the person's language (D-47, D-52): `/exchange?direction=sell&amount=500`. */
export function rateDealPath(ask: Pick<RateAlertAsk, 'direction' | 'amount' | 'lang'>): string {
  const to = new URLSearchParams({ direction: ask.direction === 'SELL_USDT' ? 'sell' : 'buy' });
  if (ask.amount) {
    to.set('amount', Money.ofMinor(ask.amount.minor, ask.amount.currency).toDecimalString().replace(/\.?0+$/, ''));
    if (ask.amount.currency === 'INR') to.set('in', 'inr');
  }
  if (ask.lang !== 'en') to.set('lang', ask.lang);
  return `/exchange?${to.toString()}`;
}

function dealKey(ask: RateAlertAsk, appBase: string | null) {
  const w = WORDS[ask.lang];
  const sells = ask.direction === 'SELL_USDT';
  const words = !ask.amount
    ? (sells ? w.sell : w.buy)
    : (ask.amount.currency === 'USDT' ? (sells ? w.sellAmount : w.buyAmount) : (sells ? w.sellFor : w.buyFor))(amountWords(ask.amount));
  return [linkButton(words, productLink(appBase ?? undefined, rateDealPath(ask)))];
}

/** The alert is written down. `marketMicro` is today's rate where it is known, `droppedMicro` the price that gave way. */
export function rateAlertKeptCard(ask: RateAlertAsk, at: { readonly marketMicro: bigint | null; readonly droppedMicro: bigint | null; readonly appBase: string | null }): TelegramCard {
  const w = WORDS[ask.lang];
  const other = ask.amount && otherSide(ask.amount, ask.priceMicro);
  return {
    tone: 'DONE',
    headline: w.kept(price(ask.priceMicro)),
    facts: [...(ask.amount && other ? [w.keptSum(price(ask.priceMicro), amountWords(ask.amount), other)] : []), ...(at.marketMicro === null ? [] : [w.now(marketPrice(ask.direction, at.marketMicro))])],
    text: at.droppedMicro === null ? w.keptText : `${w.keptText}\n${w.dropped(price(at.droppedMicro))}`,
    note: w.ends,
    buttons: [linkButton(ask.direction === 'SELL_USDT' ? w.sellNow : w.buyNow, productLink(at.appBase ?? undefined, rateDealPath(ask)))],
  };
}

/** The market is at that price already: nothing is written down, and the deal is a tap away. */
export function rateThereCard(ask: RateAlertAsk, at: { readonly marketMicro: bigint; readonly appBase: string | null }): TelegramCard {
  const w = WORDS[ask.lang];
  const other = ask.amount && otherSide(ask.amount, at.marketMicro);
  return {
    tone: 'RATE',
    headline: w.there(marketPrice(ask.direction, at.marketMicro)),
    facts: ask.amount && other ? [w.sum(amountWords(ask.amount), other)] : [],
    text: w.thereText(price(ask.priceMicro)),
    buttons: dealKey(ask, at.appBase),
  };
}

/** The one message: the market has reached the price. */
export function rateReachedCard(ask: RateAlertAsk, at: { readonly marketMicro: bigint; readonly appBase: string | null }): TelegramCard {
  const w = WORDS[ask.lang];
  const other = ask.amount && otherSide(ask.amount, at.marketMicro);
  return {
    tone: 'RATE',
    headline: w.reached(marketPrice(ask.direction, at.marketMicro)),
    facts: ask.amount && other ? [w.sum(amountWords(ask.amount), other)] : [],
    text: w.reachedText(price(ask.priceMicro)),
    note: w.once,
    buttons: dealKey(ask, at.appBase),
  };
}

/** `/stop` in a chat that had rate alerts and nothing else. */
export function rateStoppedCard(lang: RateAlertLang): TelegramCard {
  return { tone: 'QUIET', headline: WORDS[lang].stopped, text: WORDS[lang].stoppedText };
}

/** The alert was asked for and could not be written down. */
export function rateAlertFailedCard(lang: RateAlertLang): TelegramCard {
  return { tone: 'PLAIN', headline: '', text: WORDS[lang].failed };
}
