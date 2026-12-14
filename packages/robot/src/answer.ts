import type { RobotMind } from '@inrp2p/adapters';
import { Money, Rate } from '@inrp2p/kernel';
import type { RobotAction, RobotBrief } from './brief.ts';
import type { PersonFacts } from './facts.ts';
import { journeyOf } from './journey.ts';
import { PLAYBOOKS } from './playbooks.ts';
import { amountWords, inrWords, istTime, istWhen, rateWords, usdtWords } from './format.ts';
import type { DealFacts } from './scene.ts';
import { type RobotWorld, inrOf, usdtOf } from './world.ts';

/**
 * What Bhai knows to answer whatever the spot (ADR 0034 §2.8): a dozen general questions — the rate, how selling
 * works, fees, safety — each answered from the person's own state, the handbook a model may read, and the check that
 * keeps a model's figures to the record. The conversation itself — the situation's own lines first, these after, then
 * the model, then a person — is `converse.ts` (ADR 0041).
 *
 * Bhai never decides a dispute, a payment, a review or a refund, and never asks for a code, a password or a key.
 */
export type Intent =
  | 'HUMAN' | 'PAYMENT_ISSUE' | 'STATUS' | 'RATE' | 'HOW_SELL' | 'HOW_BUY' | 'FEES' | 'SAFETY' | 'TIME' | 'LIMITS'
  // ADR 0054: "sell 500 USDT", "1 lakh ka USDT chahiye @ 92" — a deal said in words: he answers with it ready to send.
  | 'DEAL'
  | 'TRADER' | 'ACCOUNT' | 'DOCUMENTS' | 'GREETING' | 'THANKS' | 'HELP' | 'UNKNOWN'
  // What people say to somebody, not to a help page: he answers these as himself (`voice.ts`).
  | 'WHO' | 'MOOD' | 'WHAT_IS' | 'NETWORK' | 'JOKE' | 'INSULT' | 'PRAISE' | 'BYE' | 'LANGUAGE' | 'CONFUSED';

/** Each intent's words, in English and the Hinglish people actually type; the first that matches wins. */
const PATTERNS: readonly (readonly [Intent, RegExp])[] = [
  // "Are you a person?" is about him; "I want a person" is a request — so who he is comes first.
  ['WHO', /\b(who (are|r) (you|u)|what (are|r) (you|u)|are (you|u) (a |an )?(real )?(bot|robot|human|ai|person|machine|program)|are (you|u) real|what'?s your name|your name|kaun ho|tum kaun|aap kaun|kon ho|tera naam|tumhara naam|naam kya)\b/],
  ['HUMAN', /^person\b|\b(human|real person|a person|agent|customer (care|support)|support team|talk to (someone|somebody|a person|support)|call me|manager|helpdesk|insaan|kisi se baat)\b/],
  // "Samajh nahi aaya" is not money that did not come: he says it again, simpler.
  ['CONFUSED', /\b(samajh nahi|samjha nahi|samajh nhi|don'?t understand|didn'?t understand|do not understand|not clear|confus(ed|ing)|what do you mean|i don'?t get it|kya matlab|matlab kya)\b/],
  ['PAYMENT_ISSUE', /\b(not (received|arrived|credited|come)|didn'?t (get|receive|arrive|come)|did not (get|receive|arrive)|haven'?t (got|received)|wrong amount|scam(med)?|cheat(ed)?|fraud|paise nahi aaye|nahi aaya|nahi mila|dispute)\b/],
  ['INSULT', /\b(stupid|dumb|idiot|useless|moron|bakwas|bekaa?r|pagal|bewa?koof|gadha|ullu|chutiya|you suck|this sucks|shut up|trash bot|garbage)\b/],
  ['MOOD', /\b(how (are|r) (you|u)|how'?s it going|how do you do|what'?s up|wh?ass?up|kaise ho|kaisa hai|kya haal|kya hal|kya chal raha|sab theek)\b/],
  ['DOCUMENTS', /\b(kyc|pan( card)?|aadhaa?r|passport|documents?|id proof|selfie|gst)\b/],
  ['WHAT_IS', /\b(what is (this|inrp2p|it)\b|what'?s (this|inrp2p)\b|what do(es)? (you|this|inrp2p|it) do|how (does|do) (this|it|inrp2p|you|the exchange|escrow|p2p) work|kaise kaam|ye kya hai|yeh kya hai|kya karta|kya karte|explain (this|it|how))/],
  ['FEES', /\b(fees?|charges?|commission|network fee|gas|kitna (cut|charge|lagega|lagta|katega|kat(ta|ega))|hidden|(what|how much) does (it|this|inrp2p|the service) cost|what('?s| is) (the|your) (cost|cut)|how much (do|does) (you|it|inrp2p) (take|charge|keep)|is (it|this) free)\b/],
  ['SAFETY', /\b(safe|safety|scam|trust|escrow|secure|guarantee|bharosa|legit|risk)\b/],
  ['NETWORK', /\b(which (network|chain)|what (network|chain)|trc[- ]?20|erc[- ]?20|bep[- ]?20|on tron|other networks?)\b/],
  ['TRADER', /\b(trader|merchant|become a|earn|margin|security reserve|reserve|liquidity|provide|apply)\b/],
  ['HOW_SELL', /\b(how (do|can|to) (i )?sell|sell (my )?usdt|usdt (sell|bech)|bechna|bechu|bech(na)? hai)\b/],
  ['HOW_BUY', /\b(how (do|can|to) (i )?buy|buy (some )?usdt|usdt (buy|kharid)|kharidna|kharidu|lena hai)\b/],
  ['TIME', /\b(how long|kitna time|kitni der|how fast|how quick|takes? (long|time))\b/],
  ['LIMITS', /\b(limits?|minimum|maximum|min|max|how much can|largest|smallest)\b/],
  ['RATE', /\b(rates?|price|bhav|bhaav|kitne ka|kya rate|today'?s rate|market)\b/],
  ['STATUS', /\b(status|where is|kahan|kab|when will|my (deal|trade|order|usdt|money|payment|request|rupees)|update|stuck|pending|progress)\b/],
  ['ACCOUNT', /\b(bank account|add (a )?bank|upi( id)?|wallets?|sign ?in|log ?in|email|telegram|open (an|my) account)\b/],
  ['LANGUAGE', /\b(hindi|hinglish|in english|english (me|mein)|which languages?|bhasha)\b/],
  ['JOKE', /\b(joke|make me laugh|something funny|chutkula|mazaa?k)\b/],
  ['THANKS', /\b(thanks|thank you|thx|ty|shukriya|dhanyavad)\b/],
  ['PRAISE', /\b(love (you|u)|good (bot|boy|job|one)|well done|awesome|amazing|great job|nice one|you('?re| are) (so )?(good|great|the best|awesome|smart|cool)|mast hai|badhiya|zabardast|shabash|sahi hai)\b/],
  ['BYE', /^(bye+|good ?bye|see (you|ya)|cya|good ?night|tata|alvida|chal(o|ta hu)? ?bye|phir milte)\b/],
  ['HELP', /^\/?(help|menu|start)\b|\bwhat can you do\b/],
  ['GREETING', /^(hi+|hello+|hey+|hii+|namaste|namaskar|ram ram|salaa?m|yo|hola|gm|good (morning|afternoon|evening)|bhai+|bro|oye|arre)\b/],
];

export function intentOf(text: string): Intent {
  const t = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  for (const [intent, re] of PATTERNS) {
    // A side and an amount said together are a deal, not a question about how — checked where "how to sell" would be.
    if (intent === 'HOW_SELL' && dealAsked(t)) return 'DEAL';
    if (!re.test(t)) continue;
    // A hello that goes on to say something else is that something else: only a short one is a greeting.
    if (intent === 'GREETING' && t.split(' ').length > 3) return 'UNKNOWN';
    return intent;
  }
  return 'UNKNOWN';
}

export interface Answer {
  readonly text: string;
  readonly action: RobotAction | null;
}

/** A deal said in words: its side, its amount in the currency it was said in, and the person's own price when they named one. */
export interface DealAsked {
  readonly direction: 'SELL_USDT' | 'BUY_USDT';
  readonly amount: string;
  readonly currency: 'USDT' | 'INR';
  readonly rate: string | null;
}

const SELLS = /\b(sell|selling|sale|bech(na|ni|u|unga|enge|o|ne)?|cash ?out|usdt (to|se) (inr|rupees?)|convert (my )?usdt)\b/;
const BUYS = /\b(buy|buying|purchase|kharid(na|ni|u|unga|enge|o|ne)?|lena|leni|lene|chahiye|chaiye|(inr|rupees?) (to|se) usdt)\b/;
const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d+))?`;
const USDT_AMOUNT = [new RegExp(String.raw`${NUM}\s*(k)?\s*(?:usdt|usd|tether|dollars?|\$)`), new RegExp(String.raw`(?:usdt|\$)\s*${NUM}\s*(k)?\b`)];
const INR_AMOUNT = [new RegExp(String.raw`(?:₹|\brs\.?|\binr)\s*${NUM}\s*(k|lakhs?|lacs?)?\b`), new RegExp(String.raw`${NUM}\s*(k|lakhs?|lacs?)?\s*(?:₹|\brs\b|rupees?|\binr\b)`), new RegExp(String.raw`${NUM}\s*(lakhs?|lacs?)\b`)];
const RATE_SAID = /(?:\bat\b|@|\brate\b|\bbhav\b|\bpe\b|\bpar\b)\s*(?:₹|rs\.?\s*)?(\d{2,3}(?:\.\d{1,2})?)\b/;

/** "1,00,000" or "2.5" with a k or lakh after it, as a plain decimal to the cent — what a person types, never more. */
function scaled(whole: string, fraction: string | undefined, unit: string | undefined): string | null {
  const digits = whole.replace(/,/g, '');
  if (digits.length > 12) return null;
  const cents = (BigInt(digits) * 100n + BigInt((fraction ?? '').slice(0, 2).padEnd(2, '0'))) * (!unit ? 1n : unit === 'k' ? 1_000n : 100_000n);
  if (cents <= 0n) return null;
  const rest = cents % 100n;
  return rest === 0n ? String(cents / 100n) : `${cents / 100n}.${String(rest).padStart(2, '0').replace(/0$/, '')}`;
}

/** A price said in a message, when it is one a rupee price can be: ₹50 to ₹200. */
function saneRate(rate: string | null): string | null {
  if (rate === null) return null;
  const micro = Rate.parse(rate, 'CLIENT').micro;
  return micro >= 50_000_000n && micro <= 200_000_000n ? rate : null;
}

/** The deal a message says, or null when it does not say one side and one amount. Never guesses a side. */
export function dealAsked(text: string): DealAsked | null {
  const t = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
  const sells = SELLS.test(t);
  const buys = BUYS.test(t);
  if (sells === buys) return null;
  const direction = sells ? 'SELL_USDT' : 'BUY_USDT';
  const rate = RATE_SAID.exec(t)?.[1] ?? null;
  // A rate said in the message is not its amount: read amounts from the rest.
  const rest = rate ? t.replace(RATE_SAID, ' ') : t;
  for (const re of USDT_AMOUNT) {
    const m = re.exec(rest);
    const v = m ? scaled(m[1]!, m[2], m[3]) : null;
    if (v) return { direction, amount: v, currency: 'USDT', rate: saneRate(rate) };
  }
  for (const re of INR_AMOUNT) {
    const m = re.exec(rest);
    const v = m ? scaled(m[1]!, m[2], m[3]?.startsWith('l') ? 'lakh' : m[3]) : null;
    if (v) return { direction, amount: v, currency: 'INR', rate: saneRate(rate) };
  }
  return null;
}

/** ADR 0054: when Bazaar is on, the session a person can be met in — "22:00 IST", "tomorrow, 13:00 IST" or "now". */
function bazaarWhen(w: RobotWorld): string | null {
  return w.bazaar ? (w.bazaar.openNow ? 'now' : istWhen(w.bazaar.at, w.now)) : null;
}

/** Where a person who is not linked to an account can write instead. */
export interface AskDeps {
  readonly mind: RobotMind | null;
  /**
   * Told when the model could not be asked (no credit, a refused key, a timeout): the person's question then goes to a
   * person as if there were no model, and whoever runs the deployment can see why. Never the question's words.
   */
  readonly onMindError?: ((error: unknown) => void) | undefined;
  /** The desk's address, when the deployment has one. */
  readonly deskEmail?: string | null;
}

const marketWords = (w: RobotWorld): string | null =>
  w.market.SELL_USDT !== null && w.market.BUY_USDT !== null
    ? `Today's market: sell at ${rateWords(w.market.SELL_USDT)}, buy at ${rateWords(w.market.BUY_USDT)} per USDT.`
    : null;

/** The person's state as the model may read it: their stage, their open request and deals, in words — nothing else. */
export function factsInWords(f: PersonFacts | null, w: RobotWorld, brief: RobotBrief | null, deal: DealFacts | null = null): string {
  const lines: string[] = [];
  // The deal in front of them first: it is what the question is about, and what a person reads first.
  if (deal) lines.push(dealInWords(deal));
  const market = marketWords(w);
  lines.push(market ?? 'The market reading is not fresh right now: no automatic price is given until it is.');
  if (!f) {
    lines.push('This person is not linked to an INRP2P account here.');
    return lines.join('\n');
  }
  const j = journeyOf(f, w.now);
  if (j.exchange) lines.push(`Exchange stage: ${j.exchange.stage}.`);
  if (j.trader) lines.push(`Trader programme stage: ${j.trader.stage}.`);
  const m = f.member;
  if (m) {
    lines.push(`Bank accounts active: ${m.banksActive}. Wallets active: ${m.walletsActive}. Waiting for the desk to verify: ${m.pendingReview}.`);
    if (m.lastRequest) lines.push(`Latest request ${m.lastRequest.ref}: ${m.lastRequest.direction === 'SELL_USDT' ? 'sell' : 'buy'} ${amountWords(m.lastRequest.amount, m.lastRequest.currency)}, status ${m.lastRequest.status}.`);
    for (const t of m.openTrades.filter((x) => x.ref !== deal?.ref).slice(0, 4)) lines.push(`Open deal ${t.ref}: ${t.direction === 'SELL_USDT' ? 'selling' : 'buying'} USDT, state ${t.state}${t.dispute ? ', a payment is in dispute (INRP2P decides)' : ''}${t.hold ? ', paused for a check' : ''}.`);
    lines.push(`Completed deals: ${m.completed}.`);
  }
  if (brief) lines.push(`What the robot shows them now: ${brief.title} — ${brief.body}`);
  return lines.join('\n');
}

/** The deal a conversation is about, in words — for the model, and for the person at INRP2P a question is passed to. */
export function dealInWords(d: DealFacts): string {
  const parts = [
    `The deal in front of them, ${d.ref}: they are the ${d.role === 'BUYER' ? 'buyer' : 'seller'} of ${usdtWords(d.usdt)} for ${inrWords(d.inr)}; step ${d.step}`,
    d.turn ? `it is ${d.turn === 'INRP2P' ? 'INRP2P’s' : d.turn === d.role ? 'their own' : 'the other side’s'} move` : null,
    d.dueBy ? `the step's time runs out at ${istTime(new Date(d.dueBy))}` : null,
    d.rail ? `rupees by ${d.rail}` : null,
    d.filedAt ? `the buyer said it paid at ${istTime(new Date(d.filedAt))}` : null,
    d.payFinal ? 'the buyer’s time is up, final minutes' : null,
    d.receiptLate ? 'the seller’s time to confirm is over, INRP2P is checking' : null,
    d.dispute ? `dispute ${d.dispute.ref} is ${d.dispute.status} (INRP2P decides)` : null,
    d.hold ? 'paused by INRP2P for a check' : null,
    d.deposit.state !== 'NONE' && d.deposit.amount ? `the seller's ${usdtWords(d.deposit.amount)} is ${d.deposit.state === 'CONFIRMED' ? 'final' : 'seen'} on TRON` : null,
    d.back ? `the seller's USDT is going back (${d.back.status})` : null,
    d.closed ? `closed: ${d.closed}` : null,
    d.support !== 'NONE' ? `a person of INRP2P is ${d.support === 'JOINED' ? 'in' : 'called to'} the deal's chat` : null,
  ];
  return `${parts.filter(Boolean).join('; ')}.`;
}

/** What INRP2P is and how it works, for the model — the same facts the site and the product state, nothing more. */
export const HANDBOOK = `INRP2P is an exchange for USDT (TRC20) and Indian rupees between people. Every deal is P2P: the rupees go directly from the buyer's own bank account or UPI to the seller's own account; INRP2P never holds rupees. INRP2P holds the seller's USDT in the deal's own escrow address and releases it only when the seller confirms the rupees arrived.
Selling USDT: add a bank account (or UPI ID) under Bank & wallets, choose Sell on the Exchange, accept the firm price, send the USDT to the deal's escrow address, the buyer pays the rupees to your account, you confirm they arrived, the escrow is released.
Buying USDT: add a TRC20 wallet, choose Buy, accept the firm price; the seller's USDT is locked in escrow first; you pay from your own account and enter the bank reference (UTR); the USDT is released to your wallet when the seller confirms.
Prices: a firm price is given for the amount asked and must be accepted within its time; nothing is committed until accepted. When no trader can price a request, it waits (24 hours by default) and the client is told the moment a price is found; that price is held for 10 minutes.
Fees: the rate is the market's; each deal shows a network fee — what TRON charges for the escrow and its transfers — as its own line before you accept. When two clients meet each other directly, INRP2P's fee is inside the price shown.
Disputes: if the seller says the rupees did not arrive, INRP2P checks both sides' evidence and decides; the USDT stays locked meanwhile. Rupees from someone else's account are refused.
Traders: people with rupees or USDT can apply to price deals: bank account in their own name, their wallet, the sides they trade — and, where the programme asks for one, a Security Reserve sent from their registered wallet; then they set a price (fixed or following the market) and go online. Orders come privately, one at a time.
Notifications: deal alerts and Bhai's (the robot's) messages come in the app, on Telegram (connect it in Account), in the browser if turned on, and by email. Bhai's suggestions can be turned off at any time.
Opening an account takes a minute: an email code or Telegram, a name, and you are in — no documents to upload. To sell, add a bank account or UPI ID in your own name; to buy, add your own TRC20 wallet. Rupees only move between accounts in the two people's own names, by UPI, IMPS or NEFT.
USDT here is on TRON (TRC20) only. USDT sent on another network does not reach a deal.
Bhai is INRP2P's robot ("bhai" is Hinglish for "bro"): he holds the escrow, watches each deal, answers questions here, and brings in a person from INRP2P when one is needed — one tap in the app, or the word "person" on Telegram. He never moves money on his own word, and he never decides a dispute.
INRP2P never asks for passwords, sign-in codes, private keys or seed phrases.`;

export function ruleAnswer(intent: Intent, f: PersonFacts | null, w: RobotWorld, brief: RobotBrief | null, readyNowUsdt: string | null, text = ''): Answer | null {
  const market = marketWords(w);
  const m = f?.member ?? null;
  const when = bazaarWhen(w);
  switch (intent) {
    case 'DEAL': {
      const d = dealAsked(text);
      if (!d) return null;
      const sell = d.direction === 'SELL_USDT';
      const ref = w.market[d.direction];
      const said = amountWords(d.amount, d.currency);
      // The other side of it at the market, about — whole rupees, USDT to the cent: what a person checks before anything else.
      const about = ref === null ? null
        : d.currency === 'USDT'
          ? (() => { const inr = inrOf(Money.parse(d.amount, 'USDT').minor, ref); return inrWords(Money.ofMinor(inr - (inr % 100n), 'INR').toDecimalString()); })()
          : (() => { const usdt = usdtOf(Money.parse(d.amount, 'INR').minor, ref); return usdtWords(Money.ofMinor(usdt - (usdt % 10_000n), 'USDT').toDecimalString()); })();
      const them = sell ? w.bazaar?.buyers : w.bazaar?.sellers;
      const other = sell ? 'buyer' : 'seller';
      const lines = [
        `${sell ? 'Sell' : 'Buy'} ${said}${d.rate ? ` at ₹${d.rate}` : ''}${about ? ` — about ${about} at today’s market (${rateWords(ref!)})` : ''}. It’s ready: one tap and it’s asked, nothing committed till you accept.`,
        when && them && them.clients > 0
          ? `If nobody prices it this minute, ${them.clients} ${other}${them.clients === 1 ? ' is' : 's are'} in Bazaar ${when === 'now' ? 'right now' : `at ${when}`} — take a seat and the deal starts by itself.`
          : when ? `If nobody prices it this minute, take a seat in Bazaar ${when === 'now' ? 'right now' : `at ${when}`} — the deal starts by itself.` : null,
      ];
      const query = `direction=${sell ? 'sell' : 'buy'}&amount=${encodeURIComponent(d.amount)}${d.currency === 'INR' ? '&in=inr' : ''}${d.rate ? `&rate=${encodeURIComponent(d.rate)}` : ''}`;
      return {
        text: lines.filter(Boolean).join(' '),
        action: m && !m.exchangeAccess ? null : { label: `${sell ? 'Sell' : 'Buy'} ${said}`, href: m ? `/exchange?${query}` : '/open-account' },
      };
    }
    case 'GREETING':
      return brief ? { text: `Hey! ${brief.title}. ${brief.body}`, action: brief.action } : { text: 'Hey! I’m Bhai — INRP2P’s robot. Connect your Telegram in your INRP2P workspace and I’ll tell you about your own deals right here.', action: null };
    case 'THANKS':
      return { text: 'Anytime — that’s what a bhai is for.', action: null };
    case 'HELP':
      return {
        text: 'Ask me anything — where your deal or request is, today’s rate, how selling or buying works, fees, safety, or how to become a trader. And if you want a human, just say "person".',
        action: null,
      };
    case 'STATUS':
      if (!brief) return { text: 'Connect this chat to your INRP2P account (Account & security → Telegram) and I’ll tell you exactly where your requests and deals stand.', action: null };
      return { text: `${brief.title}. ${brief.body}`, action: brief.action };
    case 'PAYMENT_ISSUE': {
      const deal = m?.openTrades[0];
      if (!deal) return null;
      if (deal.dispute) return { text: `Breathe — ${deal.ref} is with INRP2P: a person is checking both sides' evidence and decides. The USDT stays locked in escrow until then — nothing is lost while it checks.`, action: { label: 'Open the deal', href: `/trades/${deal.ref}` } };
      return {
        text: `Okay, I see ${deal.ref}. If money you expected has not arrived, say so on the deal ("It did not arrive") — INRP2P then checks both sides and decides. The USDT stays locked in escrow meanwhile; never release it before the rupees are in your account.`,
        action: { label: 'Open the deal', href: `/trades/${deal.ref}` },
      };
    }
    case 'RATE':
      return {
        text: `${market ?? 'No fresh market reading right now, so automatic prices are paused until it is back.'} Tell me an amount and I’ll get you one firm price for all of it — nothing is committed until you accept.${readyNowUsdt ? ` Right now a trader can take up to about ${readyNowUsdt} USDT.` : ''}`,
        action: m?.exchangeAccess ? { label: 'Ask for a price', href: '/exchange' } : null,
      };
    case 'HOW_SELL':
      return {
        text: `Easy. ${m && m.banksActive === 0 ? 'First add a bank account or UPI ID under Bank & wallets. Then choose' : 'Choose'} Sell on the Exchange and enter your USDT. Accept the firm price, send the USDT to the deal's own escrow address, and the buyer pays rupees straight to your account. You confirm they arrived; only then is the escrow released.${when && w.bazaar!.buyers.clients > 0 ? ` ${w.bazaar!.buyers.clients} buyer${w.bazaar!.buyers.clients === 1 ? ' wants' : 's want'} ${usdtWords(w.bazaar!.buyers.usdt)} in Bazaar ${when === 'now' ? 'right now' : `at ${when}`}.` : ''}`,
        action: m && m.banksActive === 0 ? { label: 'Add a bank account', href: '/destinations' } : { label: 'Sell USDT', href: '/exchange?direction=sell' },
      };
    case 'HOW_BUY':
      return {
        text: `Easy. ${m && m.walletsActive === 0 ? 'First add your TRC20 wallet under Bank & wallets. Then choose' : 'Choose'} Buy on the Exchange. Accept the firm price; the seller's USDT is locked in escrow before you pay. Pay from your own account, enter the reference, and the USDT is released to your wallet when the seller confirms.${when && w.bazaar!.sellers.clients > 0 ? ` ${w.bazaar!.sellers.clients} seller${w.bazaar!.sellers.clients === 1 ? ' brings' : 's bring'} ${usdtWords(w.bazaar!.sellers.usdt)} to Bazaar ${when === 'now' ? 'right now' : `at ${when}`}.` : ''}`,
        action: m && m.walletsActive === 0 ? { label: 'Add a wallet', href: '/destinations' } : { label: 'Buy USDT', href: '/exchange?direction=buy' },
      };
    case 'FEES':
      return {
        text: 'No hidden cut — the rate is the market\'s. Each deal shows the network fee — what TRON charges for its escrow and transfers — as its own line before you accept; nothing else is taken from you. When you meet another client directly, INRP2P\'s fee is already inside the price you see.',
        action: null,
      };
    case 'SAFETY':
      return {
        text: 'Nobody has to trust a stranger here — that’s my whole job. The seller\'s USDT is locked in INRP2P\'s escrow before any rupees move, and released only when the seller confirms the rupees landed. If they say they did not, INRP2P checks both sides and decides. Rupees only ever move between the two people\'s own accounts.',
        action: null,
      };
    case 'TIME':
      return {
        text: `Quick. A price comes in seconds when a trader is online for your amount.${when ? ` If none is, Bazaar meets buyers and sellers twice a day, 13:00 and 22:00 IST — take a seat and your deal starts there by itself${when === 'now' ? ' (one is on right now)' : `; the next is at ${when}`}.` : ''} After that, most of a deal is the bank transfer itself — IMPS and UPI usually land in minutes. Every step shows its own clock on the deal, so you’re never guessing.`,
        action: null,
      };
    case 'LIMITS':
      return {
        text: `No fixed size: you get a price for what traders online can take.${readyNowUsdt ? ` Right now that is up to about ${readyNowUsdt} USDT.` : ''} If your amount is outside it, the Exchange tells you the range — or I keep looking for a trader for you.`,
        action: m?.exchangeAccess ? { label: 'Ask for a price', href: '/exchange' } : null,
      };
    case 'NETWORK':
      return {
        text: 'TRON only — USDT as TRC20. Anything sent on another network (ERC20, BEP20) never reaches a deal, so check the network before you send. The deal shows its own address and the exact amount.',
        action: null,
      };
    case 'DOCUMENTS':
      return {
        text: 'No paperwork to start: a name and you’re in — no documents to upload. Rupees only move between accounts in your own name, so add your own bank account or UPI ID. For anything more specific about documents, a person at INRP2P answers.',
        action: m ? { label: 'Bank & wallets', href: '/destinations' } : null,
      };
    case 'TRADER': {
      const t = f ? journeyOf(f, w.now).trader : null;
      if (t && f) {
        const p = PLAYBOOKS.find((x) => x.track === 'TRADER' && x.stage === t.stage);
        const d = p?.compose(f, t, w, 1);
        if (d) return { text: `${d.title}. ${d.body}`, action: { label: 'Open Traders', href: d.href } };
        if (t.stage === 'IN_REVIEW') return { text: 'Your application is with the desk: a person at INRP2P looks at what the rules could not settle. I tell you the moment it is decided.', action: { label: 'Open Traders', href: '/traders' } };
        if (t.stage === 'LIVE') return { text: 'You are online: orders on your sides come to you privately, one at a time. Keep your prices current, or let them follow the market.', action: { label: 'Open Traders', href: '/traders' } };
      }
      return {
        text: w.start.noReserve
          ? 'Want to be the one naming the price? Traders price deals for clients and earn their margin over the market. Apply under Traders: a bank account in your own name, your wallet, the sides you trade. No deposit to start — your first deals are small and the limit grows with every deal. Set your price (fixed or following the market) and go online.'
          : 'Want to be the one naming the price? Traders price deals for clients and earn their margin over the market. Apply under Traders: a bank account in your own name, your wallet, the sides you trade. Send your Security Reserve from that wallet, set your price (fixed or following the market) and go online.',
        action: { label: 'Become a trader', href: '/traders' },
      };
    }
    case 'ACCOUNT':
      if (m) {
        const pending = m.pendingReview > 0 ? ` ${m.pendingReview === 1 ? 'One is' : `${m.pendingReview} are`} waiting for the desk to verify.` : '';
        return { text: `You have ${m.banksActive} active bank account${m.banksActive === 1 ? '' : 's'} and ${m.walletsActive} active wallet${m.walletsActive === 1 ? '' : 's'}.${pending} Add or change them under Bank & wallets; Telegram and sign-in are under Account & security.`, action: { label: 'Bank & wallets', href: '/destinations' } };
      }
      return { text: 'Open your account in the workspace — it takes a minute. Bank accounts, wallets, Telegram and sign-in are all managed there.', action: { label: 'Open my account', href: '/open-account' } };
    default:
      return null;
  }
}

/** Every figure the model wrote must be one it was given: otherwise the answer is not heard. */
export function figuresGrounded(answer: string, sources: string): boolean {
  const known = new Set((sources.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => x.replace(/,/g, '').replace(/\.0+$/, '')));
  for (const raw of answer.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
    const n = raw.replace(/,/g, '').replace(/\.0+$/, '');
    if (/^\d$/.test(n)) continue;
    if (!known.has(n)) return false;
  }
  return true;
}

export const SECRETS = /\b(otp|password|passcode|seed phrase|private key|mnemonic|pin)\b/i;
