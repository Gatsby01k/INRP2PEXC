import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCE, type DealFacts, HANDBOOK, PERSONA, type PersonFacts, type RobotWorld, type Scene, briefFrom, intentOf, journeyOf, nod, otherScript, pick, ruleAnswer, scriptOf, smallTalk, unknown, unread,
} from '../src/index.ts';

/**
 * Bhai as somebody (owner, 2026-12-01: "he answers like a dull, unfriendly machine, with no character or emotion — and
 * drops almost everything on a human"): what people say to somebody is answered as himself; what he does not know he
 * says, with a person offered — never sent for; and the model is told who he is, not only what he may not say.
 */
const NOW = new Date('2026-12-01T08:00:00Z');
const micro = (rupees: string) => BigInt(rupees.replace('.', '').padEnd(rupees.split('.')[0]!.length + 6, '0'));
const world: RobotWorld = {
  now: NOW, market: { SELL_USDT: micro('96.40'), BUY_USDT: micro('97.10') }, autoQuote: true, autoReview: true,
  peer: { enabled: false, feeBps: 25, minDealUsdtMinor: 50_000_000n }, sides: [], start: { noReserve: false, dealMinor: 0n },
  demand: { SELL_USDT: { requests: 0, usdtMinor: 0n }, BUY_USDT: { requests: 0, usdtMinor: 0n } },
};
const person: PersonFacts = {
  userId: 'u1', createdAt: new Date(NOW.getTime() - 5 * 3_600_000), email: 'asha@example.in', telegramChat: null, telegramLinked: false, push: false, lastSeenAt: null, activeNow: true,
  traderLead: false, trader: null, lastNotifiedAt: null, touches: [], preference: DEFAULT_PREFERENCE,
  member: { clientId: 'c1', clientName: 'Asha', role: 'CLIENT_ADMIN', canAcceptQuotes: true, exchangeAccess: true, createdAt: new Date(NOW.getTime() - 5 * 3_600_000), banksActive: 1, walletsActive: 1, pendingReview: 0, requests: 0, lastRequest: null, liveQuote: null, openTrades: [], completed: 0, lastTrade: null },
};
const deal: DealFacts = {
  ref: 'IX-261201-0007', href: '/trades/IX-261201-0007', as: 'CLIENT', role: 'BUYER', step: 'PAY', turn: 'BUYER', dueBy: new Date(NOW.getTime() + 12 * 60_000).toISOString(), usdt: '500', inr: '48550', rail: 'IMPS', filedAt: null,
  payFinal: false, receiptLate: false, dispute: null, hold: false, support: 'NONE', chatOpen: true, deposit: { state: 'NONE', amount: null, exact: null }, back: null, closed: null, receipt: false,
};
function scene(s: { deal?: DealFacts | null; channel?: Scene['channel'] } = {}): Scene {
  const journey = journeyOf(person, NOW);
  return { now: NOW, channel: s.channel ?? 'APP', facts: person, journey, world, brief: briefFrom(person, journey, world, { deal: null, tradersOnline: null, question: null }), deal: s.deal ?? null, ask: null, question: null };
}

/** What his visor's LEDs can draw (`apps/web/.../led/font.ts`), and how wide the glass is. */
const VISOR = /^[A-Z0-9₹.,\-+%·/!?'’→←▲▼↓♥ ]{1,5}$/;

describe('what people say to somebody is heard as that', () => {
  it('who he is, how he is, what this is — in English and in Hinglish', () => {
    expect(intentOf('who are you')).toBe('WHO');
    expect(intentOf('Are you a bot?')).toBe('WHO');
    expect(intentOf('tum kaun ho')).toBe('WHO');
    expect(intentOf('kaise ho bhai')).toBe('MOOD');
    expect(intentOf('hi how are you')).toBe('MOOD');
    expect(intentOf('how does it work')).toBe('WHAT_IS');
    expect(intentOf('ye kya hai')).toBe('WHAT_IS');
    expect(intentOf('which network do you use')).toBe('NETWORK');
    expect(intentOf('tell me a joke')).toBe('JOKE');
    expect(intentOf('you are useless')).toBe('INSULT');
    expect(intentOf('love you bhai')).toBe('PRAISE');
    expect(intentOf('bye')).toBe('BYE');
    expect(intentOf('hindi me bolo')).toBe('LANGUAGE');
  });

  it('“are you a person?” is about him; “I want a person” — or the bare word he tells people to say — is a request', () => {
    expect(intentOf('are you a real person')).toBe('WHO');
    expect(intentOf('I want to talk to a real person')).toBe('HUMAN');
    expect(intentOf('person')).toBe('HUMAN');
    expect(intentOf('Person please')).toBe('HUMAN');
  });

  it('a hello is a greeting only when it is just a hello', () => {
    expect(intentOf('hi')).toBe('GREETING');
    expect(intentOf('hey bhai')).toBe('GREETING');
    expect(intentOf('bhai')).toBe('GREETING');
    expect(intentOf('bhai ye sab mere bas ka hai kya')).toBe('UNKNOWN');
    expect(intentOf('hello can you tell me about taxes in India')).toBe('UNKNOWN');
  });

  it('“samajh nahi aaya” is not money that did not come', () => {
    expect(intentOf('bhai kuch samajh nahi aaya yaar')).toBe('CONFUSED');
    expect(intentOf('I don’t understand')).toBe('CONFUSED');
    expect(intentOf('paise nahi aaye abhi tak')).toBe('PAYMENT_ISSUE');
  });

  it('the questions about the product keep their own answers', () => {
    expect(intentOf('KYC required?')).toBe('DOCUMENTS');
    expect(intentOf('is it safe')).toBe('SAFETY');
    expect(intentOf('how do I sell usdt')).toBe('HOW_SELL');
    expect(intentOf('what is the rate')).toBe('RATE');
    expect(intentOf('any hidden fees?')).toBe('FEES');
  });
});

describe('he answers as himself', () => {
  it('who he is: a robot, by name, never one pretending to be human', () => {
    const q = smallTalk('WHO', scene(), 'who are you', { model: false })!;
    expect(q).toMatchObject({ tone: 'happy', visor: 'BHAI' });
    expect(q.lines.join(' ')).toMatch(/I’m Bhai/);
    expect(q.lines.join(' ')).toMatch(/A robot, yes — never one pretending to be human/);
  });

  it('how he is: glad, and straight to what he can do — the deal in front of them, or the market’s own figures', () => {
    expect(smallTalk('MOOD', scene(), 'how are you', { model: false })!.lines[1]).toContain('sell at ₹96.40, buy at ₹97.10');
    expect(smallTalk('MOOD', scene({ deal }), 'how are you', { model: false })!.lines[1]).toContain('IX-261201-0007');
  });

  it('an insult is taken with grace, and a human is offered — in the bot’s chat by the word that brings one', () => {
    expect(smallTalk('INSULT', scene(), 'useless', { model: false })).toMatchObject({ visor: 'OOPS', person: true, lines: ['Ouch — fair enough.', expect.stringContaining('one tap')] });
    expect(smallTalk('INSULT', scene({ channel: 'TELEGRAM' }), 'useless', { model: false })!.lines[1]).toContain('say “person”');
  });

  it('every word for his visor is one its LEDs can draw, as wide as the glass', () => {
    const quips = [
      ...(['WHO', 'MOOD', 'WHAT_IS', 'JOKE', 'INSULT', 'PRAISE', 'THANKS', 'BYE', 'LANGUAGE'] as const).flatMap((i) => ['a', 'bb', 'ccc', 'dddd'].map((seed) => smallTalk(i, scene(), seed, { model: true })!)),
      nod('ok'), nod('okay'), unknown(scene(), 'x'), unknown(scene({ deal }), 'yy'), unread(scene()),
    ];
    for (const q of quips) {
      expect(q.visor, q.lines[0]).toMatch(VISOR);
      expect(q.lines.length).toBeGreaterThan(0);
      for (const l of q.lines) expect(l).not.toMatch(/kindly|please note|unfortunately|as an ai/i);
    }
  });

  it('small talk is never an answer about the product: a question about fees or safety is not his to improvise', () => {
    for (const i of ['FEES', 'SAFETY', 'RATE', 'HOW_SELL', 'TIME', 'LIMITS', 'DOCUMENTS', 'PAYMENT_ISSUE', 'UNKNOWN'] as const) expect(smallTalk(i, scene(), 'x', { model: true })).toBeNull();
  });

  it('the same message gets the same line; different messages need not', () => {
    expect(pick(['a', 'b', 'c'], 'kaise ho')).toBe(pick(['a', 'b', 'c'], 'kaise ho'));
    expect(new Set(['one', 'two', 'three', 'four', 'five', 'six'].map((s) => unknown(scene(), s).lines[0])).size).toBeGreaterThan(1);
  });
});

describe('what he does not know', () => {
  it('he says so in his own words, with no figure — and a human one tap away, or one word away in the bot’s chat', () => {
    const q = unknown(scene(), 'can my cousin trade for me');
    expect(q).toMatchObject({ tone: 'calm', visor: 'HMM?', person: true });
    expect(q.lines[0]).toMatch(/That one I don’t know|you’ve got me there|Not something I know yet/);
    expect(q.lines.join(' ')).not.toMatch(/\d/);
    expect(q.lines[1]).toContain('Want a human? One tap.');
    expect(unknown(scene({ channel: 'TELEGRAM' }), 'x').lines[1]).toContain('say “person”');
  });

  it('words in a script he cannot read by rule are told from words he can', () => {
    expect(otherScript('привет как дела')).toBe(true);
    expect(otherScript('मेरा पैसा नहीं आया')).toBe(true);
    expect(otherScript('paise nahi aaye')).toBe(false);
    expect(otherScript('ok 👍')).toBe(false);
    expect(otherScript('₹500?')).toBe(false);
    expect(unread(scene()).lines.join(' ')).toMatch(/English and Hinglish/);
  });

  it('documents: what the product itself says — no paperwork to start — and nothing invented beyond it', () => {
    const a = ruleAnswer('DOCUMENTS', person, world, null, null)!;
    expect(a.text).toContain('no documents to upload');
    expect(a.text).toContain('accounts in your own name');
  });
});

describe('who the model is told he is', () => {
  it('a character first — and the rules he keeps', () => {
    expect(PERSONA).toMatch(/You are Bhai/);
    expect(PERSONA).toMatch(/elder brother/);
    expect(PERSONA).toMatch(/Small talk is fine/);
    expect(PERSONA).toMatch(/Never state a rate, an amount, a time, a fee, a limit or a status that is not written there/);
    expect(PERSONA).toMatch(/Never decide or predict a dispute/);
    expect(PERSONA).toMatch(/Never ask for or accept a password/);
    // Not knowing is not a reason to send for a human.
    expect(PERSONA).toMatch(/That is not a hand-off/);
    expect(PERSONA).toMatch(/handoff: true only when this person needs a human being now/);
  });

  it('the handbook says what he may say about himself, documents and the network — so those are answered, not passed on', () => {
    expect(HANDBOOK).toMatch(/no documents to upload/);
    expect(HANDBOOK).toMatch(/TRON \(TRC20\) only/);
    expect(HANDBOOK).toMatch(/Bhai is INRP2P's robot/);
  });
});

describe('the scripts greet like him', () => {
  it('a chat with no account behind it is still welcomed', () => {
    const journey = null;
    const stranger: Scene = { now: NOW, channel: 'TELEGRAM', facts: null, journey, world, brief: null, deal: null, ask: null, question: null };
    expect(scriptOf(stranger).open).toMatchObject({ tone: 'happy', visor: 'HI!', lines: ['Hey! I’m Bhai — INRP2P’s robot.', expect.stringContaining('ask me anything about how it works')] });
  });
});
