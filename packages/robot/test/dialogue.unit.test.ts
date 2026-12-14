import { describe, expect, it } from 'vitest';
import {
  type Beat, DEFAULT_PREFERENCE, type DealFacts, type PersonFacts, REPLIES_SHOWN, type RobotWorld, type Scene, beatLabel, beatText, briefFrom, consentBeat, doorOf, hearIn, hearsConsent, journeyOf, openBeat,
  replyBeat, scriptOf, sentences,
} from '../src/index.ts';

const NOW = new Date('2026-12-01T08:00:00Z'); // 13:30 IST
const MIN = 60_000;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * MIN).toISOString();
const micro = (rupees: string) => BigInt(rupees.replace('.', '').padEnd(rupees.split('.')[0]!.length + 6, '0'));

const world: RobotWorld = {
  now: NOW, market: { SELL_USDT: micro('96.40'), BUY_USDT: micro('97.10') }, autoQuote: true, autoReview: true,
  peer: { enabled: false, feeBps: 25, minDealUsdtMinor: 50_000_000n }, sides: [], start: { noReserve: false, dealMinor: 0n },
  demand: { SELL_USDT: { requests: 0, usdtMinor: 0n }, BUY_USDT: { requests: 0, usdtMinor: 0n } },
};

type Member = NonNullable<PersonFacts['member']>;
const member = (m: Partial<Member> = {}): Member => ({
  clientId: 'c1', clientName: 'Asha', role: 'CLIENT_ADMIN', canAcceptQuotes: true, exchangeAccess: true, createdAt: new Date(NOW.getTime() - 5 * 3_600_000), banksActive: 1, walletsActive: 1,
  pendingReview: 0, requests: 0, lastRequest: null, liveQuote: null, openTrades: [], completed: 0, lastTrade: null, ...m,
});
const person = (p: Partial<PersonFacts> = {}): PersonFacts => ({
  userId: 'u1', createdAt: new Date(NOW.getTime() - 5 * 3_600_000), email: 'asha@example.in', telegramChat: null, telegramLinked: false, push: false, lastSeenAt: null, activeNow: true,
  traderLead: false, member: member(), trader: null, lastNotifiedAt: null, touches: [], preference: DEFAULT_PREFERENCE, ...p,
});

const deal = (d: Partial<DealFacts> = {}): DealFacts => ({
  ref: 'IX-261201-0007', href: '/trades/IX-261201-0007', as: 'CLIENT', role: 'BUYER', step: 'PAY', turn: 'BUYER', dueBy: at(12), usdt: '500', inr: '48550', rail: 'IMPS', filedAt: null,
  payFinal: false, receiptLate: false, dispute: null, hold: false, support: 'NONE', chatOpen: true, deposit: { state: 'NONE', amount: null, exact: null }, back: null, closed: null, receipt: false, ...d,
});

function scene(s: { facts?: PersonFacts | null; deal?: DealFacts | null; ask?: Scene['ask']; question?: Scene['question']; channel?: Scene['channel'] } = {}): Scene {
  const facts = s.facts === undefined ? person() : s.facts;
  const journey = facts ? journeyOf(facts, NOW) : null;
  return {
    now: NOW, channel: s.channel ?? 'APP', facts, journey, world,
    brief: facts && journey ? briefFrom(facts, journey, world, { deal: null, tradersOnline: s.ask?.tradersOnline ?? null, question: null }) : null,
    deal: s.deal ?? null, ask: s.ask ?? null, question: s.question ?? null,
  };
}

const figures = (b: Beat) => (beatText(b).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => x.replace(/,/g, ''));

describe('a buyer, step by step', () => {
  it('waits while the seller locks: never told to pay, told what happens if nothing comes', () => {
    const s = scene({ deal: deal({ step: 'ESCROW', turn: 'SELLER' }) });
    const open = openBeat(s);
    expect(open).toMatchObject({ id: 'deal.escrow.buyer', tone: 'guard' });
    expect(open.lines[0]).toBe('Don’t pay yet.');
    expect(open.facts[0]).toMatchObject({ label: 'Seller has until', value: '13:42 IST', until: at(12) });
    expect(replyBeat(s, 'now')!.beat.lines[0]).toMatch(/^No/);
    // Someone who says they already paid — before any escrow — is the one case a person is needed at once.
    expect(hearIn(s, 'bhai maine payment kar diya')).toBe('paid');
    expect(replyBeat(s, 'paid')!.beat).toMatchObject({ tone: 'alert', moves: [{ kind: 'DO', act: { type: 'CALL_PERSON', deal: 'IX-261201-0007', as: 'CLIENT' } }] });
    // …and that line is heard, never offered.
    expect(open.replies.map((r) => r.id)).not.toContain('paid');
  });

  it('pays: the amount of record, the clock of record, and the off-path worries one line away', () => {
    const s = scene({ deal: deal() });
    const open = openBeat(s);
    expect(open.lines[0]).toBe('500 USDT is locked. Safe to pay now.');
    expect(open.about).toBe('Buying 500 USDT · IX-261201-0007');
    expect(open.lines[1]).toContain('₹48,550');
    expect(open.replies.map((r) => r.say)).toEqual(['I’ve paid — what now?', 'My bank shows a different name', 'My payment failed or is pending', 'I can’t pay in time']);
    expect(hearIn(s, 'I have paid, now what')).toBe('paid');
    expect(hearIn(s, 'naam alag aa raha hai')).toBe('name');
    expect(hearIn(s, 'the name is different in gpay')).toBe('name');
    expect(hearIn(s, 'upi is down')).toBe('failed');
    expect(hearIn(s, 'payment pending dikha raha')).toBe('failed');
    expect(hearIn(s, 'i cant pay in time')).toBe('time');
    expect(hearIn(s, 'can i pay from my wife’s account')).toBe('other');
    expect(hearIn(s, 'how do i pay')).toBe('how');
    expect(replyBeat(s, 'name')!.beat).toMatchObject({ tone: 'guard', moves: [{ kind: 'GO', href: '/trades/IX-261201-0007' }] });
    expect(replyBeat(s, 'time')!.beat.lines.join(' ')).toContain('Never pay after it closes');
  });

  it('in the final minutes says so, and still never asks for a payment that would not count', () => {
    const open = openBeat(scene({ deal: deal({ payFinal: true, dueBy: at(4) }) }));
    expect(open.lines[0]).toBe('Your time is up — these are the final minutes.');
    expect(open.facts[0]!.label).toBe('Closes at');
  });

  it('paid and waiting: the seller’s clock, then INRP2P by itself — and nothing is cancelled', () => {
    const s = scene({ deal: deal({ step: 'CONFIRM', turn: 'SELLER', filedAt: at(-3), dueBy: at(27) }) });
    expect(openBeat(s).lines[0]).toBe('The seller is checking their bank.');
    expect(hearIn(s, 'i paid why is nothing happening')).toBe('nothing');
    expect(hearIn(s, 'kitna time lagega')).toBe('nothing');
    const b = replyBeat(s, 'nothing')!.beat;
    expect(b.lines[0]).toBe('Your payment is filed. The seller has until 13:57 IST.');
    expect(b.lines[1]).toContain('INRP2P steps in by itself');
    expect(hearIn(s, 'seller is not replying')).toBe('silent');
    expect(hearIn(s, 'I typed the wrong UTR')).toBe('ref');
    expect(replyBeat(s, 'ref')!.beat.moves[0]).toMatchObject({ kind: 'DO', act: { type: 'CALL_PERSON', note: 'I entered the wrong bank reference' } });
    // Late: no clock runs, INRP2P already has it.
    const late = scene({ deal: deal({ step: 'CONFIRM', turn: 'SELLER', filedAt: at(-40), dueBy: null, receiptLate: true }) });
    expect(openBeat(late)).toMatchObject({ facts: [] });
    expect(replyBeat(late, 'nothing')!.beat.lines[0]).toBe('The seller’s time ran out, so INRP2P took it.');
  });

  it('a dispute: how INRP2P decides, what helps — never what it will decide', () => {
    const s = scene({ deal: deal({ step: 'CONFIRM', turn: 'INRP2P', dueBy: null, filedAt: at(-30), dispute: { ref: 'PD-000004', status: 'OPEN', buyerAnswered: false } }) });
    const open = openBeat(s);
    expect(open).toMatchObject({ id: 'deal.dispute.buyer', moves: [{ kind: 'GO', label: 'Add my side' }] });
    expect(hearIn(s, 'what proof should i send')).toBe('evidence');
    expect(hearIn(s, 'will i lose my money')).toBe('decide');
    const decide = replyBeat(s, 'decide')!.beat.lines.join(' ');
    expect(decide).toContain('If they show your ₹48,550 reached the seller’s account, the 500 USDT is released to you.');
    expect(decide).not.toMatch(/you will (win|get|lose)|don't worry|certainly/i);
    // Once its side is in, nothing more is asked of it.
    const answered = openBeat(scene({ deal: deal({ step: 'CONFIRM', turn: 'INRP2P', dueBy: null, dispute: { ref: 'PD-000004', status: 'OPEN', buyerAnswered: true } }) }));
    expect(answered.moves).toEqual([]);
    expect(answered.lines.join(' ')).toContain('Your side is with INRP2P.');
  });

  it('a closed deal: don’t pay — and the buyer who did pay gets a person in one tap', () => {
    const s = scene({ deal: deal({ step: 'CANCELLED', turn: null, dueBy: null, closed: 'NOT_PAID_IN_TIME' }) });
    expect(openBeat(s).lines[0]).toBe('This deal is closed. Don’t pay for it.');
    expect(hearIn(s, 'maine paise bhej diye aur cancel ho gaya')).toBe('paid');
    const b = replyBeat(s, 'paid')!.beat;
    expect(b).toMatchObject({ tone: 'alert', moves: [{ kind: 'DO', label: 'Bring a person in', act: { type: 'CALL_PERSON', note: 'I paid, and the deal was cancelled' } }] });
    expect(replyBeat(s, 'why')!.beat.lines[0]).toBe('The time to pay ran out before a payment was filed.');
    expect(replyBeat(s, 'again')!.beat.moves[0]).toMatchObject({ kind: 'GO', href: '/exchange?direction=buy&amount=500' });
    // Its chat closed a week later: the person is reached through the desk instead.
    const old = scene({ deal: deal({ step: 'CANCELLED', turn: null, dueBy: null, closed: 'NOT_PAID_IN_TIME', chatOpen: false }) });
    expect(replyBeat(old, 'paid')!.beat.moves[0]).toMatchObject({ kind: 'DO', act: { type: 'ASK_PERSON', note: 'I paid, and the deal was cancelled' } });
  });
});

describe('a seller, step by step', () => {
  const sell = (d: Partial<DealFacts> = {}) => deal({ role: 'SELLER', step: 'ESCROW', turn: 'SELLER', deposit: { state: 'NONE', amount: null, exact: '500.000137' }, ...d });

  it('sends the exact amount; what has reached TRON is said as TRON shows it', () => {
    const s = scene({ deal: sell() });
    expect(openBeat(s).lines[0]).toBe('Send exactly 500.000137 USDT to the deal’s address.');
    expect(hearIn(s, 'i sent it but its not showing')).toBe('sent');
    expect(replyBeat(s, 'sent')!.beat.lines[0]).toBe('Nothing has reached this address yet.');
    expect(hearIn(s, 'sent on bep20 by mistake')).toBe('network');
    expect(replyBeat(s, 'network')!.beat).toMatchObject({ tone: 'alert' });
    const seen = scene({ deal: sell({ deposit: { state: 'DETECTED', amount: '500.000137', exact: '500.000137' } }) });
    expect(openBeat(seen).lines[0]).toBe('Got it — 500.000137 USDT seen on TRON.');
    expect(replyBeat(seen, 'sent')!.beat.lines[0]).toBe('It is here — I see it.');
  });

  it('guards the escrow while the buyer pays', () => {
    const s = scene({ deal: sell({ step: 'PAY', turn: 'BUYER' }) });
    expect(openBeat(s)).toMatchObject({ tone: 'guard', facts: [{ label: 'Buyer has until' }] });
    expect(hearIn(s, 'he is asking me to release first')).toBe('first');
    expect(replyBeat(s, 'first')!.beat.lines[0]).toBe('Never. That is the scam.');
    expect(hearIn(s, 'buyer sent a screenshot')).toBe('shot');
    expect(hearIn(s, 'buyer is not paying')).toBe('slow');
    expect(hearIn(s, 'paise aa gaya')).toBe('early');
  });

  it('asked whether the rupees arrived: the bank app decides, and every wrong arrival has its own way', () => {
    const s = scene({ deal: sell({ step: 'CONFIRM', turn: 'SELLER', filedAt: at(-2), dueBy: at(28), rail: 'NEFT' }) });
    const open = openBeat(s);
    expect(open.lines[0]).toBe('Check your bank app, not a screenshot.');
    expect(open.replies.map((r) => r.id)).toEqual(['missing', 'name', 'amount', 'sure']);
    expect(hearIn(s, 'paise nahi aaye')).toBe('missing');
    expect(replyBeat(s, 'missing')!.beat.lines[0]).toBe('NEFT can take an hour or two — it may still be on its way.');
    expect(hearIn(s, 'it came from another name')).toBe('name');
    expect(hearIn(s, 'amount is less')).toBe('amount');
    expect(hearIn(s, 'i confirmed by mistake')).toBe('mistake');
    // Opening a dispute stays on the deal's own control: the dialogue only leads there.
    for (const r of ['missing', 'name', 'amount']) expect(replyBeat(s, r)!.beat.moves.every((m) => m.kind === 'GO')).toBe(true);
  });

  it('an undone deal: where the USDT is, in the words of its return', () => {
    const s = scene({ deal: sell({ step: 'REFUND', turn: 'INRP2P', dueBy: null, back: { status: 'SENDING', amount: '500.000137' }, closed: 'NOT_PAID_IN_TIME' }) });
    expect(openBeat(s).lines).toEqual(['Your 500.000137 USDT is coming back.', 'It is on TRON now, on its way to the wallet you sent it from.']);
    expect(replyBeat(s, 'why')!.beat.lines[0]).toBe('The buyer didn’t pay in time.');
  });

  it('a trader on the same deal hears the same guard, with no client-only moves', () => {
    const s = scene({ deal: sell({ as: 'TRADER', ref: 'TO-261201-0003', href: '/traders/orders/TO-261201-0003', step: 'DONE', turn: null, dueBy: null, receipt: true }) });
    expect(openBeat(s).moves).toEqual([]);
    expect(hearIn(s, 'my bank has put a lien on the account')).toBe('recall');
    expect(replyBeat(s, 'recall')!.beat.moves[0]).toMatchObject({ kind: 'DO', act: { type: 'CALL_PERSON', deal: 'TO-261201-0003', as: 'TRADER' } });
  });
});

describe('a deal on hold', () => {
  it('says nothing is lost and no clock runs — whoever asks', () => {
    for (const role of ['BUYER', 'SELLER'] as const) {
      const s = scene({ deal: deal({ role, hold: true, dueBy: null }) });
      expect(openBeat(s)).toMatchObject({ id: 'deal.hold', facts: [] });
      expect(hearIn(s, 'why is it paused')).toBe('why');
    }
  });
});

describe('the Exchange', () => {
  const waitingRequest = { id: 'r', ref: 'RQ-261201-0002', status: 'OPEN', direction: 'SELL_USDT' as const, fixedSide: 'BASE' as const, amount: '2000', currency: 'USDT' as const, createdAt: new Date(NOW.getTime() - 3_600_000), closedAt: null, waitingUntil: new Date(NOW.getTime() + 20 * 3_600_000), noPriceReason: 'NO_OFFER', peerPaused: false, seated: false, createdBy: 'u1' };

  it('a waiting request: why there is no price is answered from what the search knows', () => {
    const facts = person({ member: member({ requests: 1, lastRequest: waitingRequest }) });
    const nobody = scene({ facts, ask: { ref: waitingRequest.ref, tradersOnline: 0, readyNowUsdt: null } });
    expect(openBeat(nobody)).toMatchObject({ id: 'ask.waiting' });
    expect(replyBeat(nobody, 'why')!.beat.lines[0]).toBe('Nobody with that side is online right now.');
    const some = scene({ facts, ask: { ref: waitingRequest.ref, tradersOnline: 2, readyNowUsdt: '800' } });
    const why = replyBeat(some, 'why')!.beat;
    expect(why.lines[0]).toBe('Traders online can take about 800 USDT right now.');
    expect(why.moves[0]).toMatchObject({ kind: 'GO', href: '/exchange?direction=sell&amount=800' });
    expect(hearIn(some, 'stop looking')).toBe('stop');
    expect(replyBeat(some, 'stop')!.beat.moves[0]).toMatchObject({ kind: 'DO', act: { type: 'STOP_LOOKING', request: 'RQ-261201-0002' } });
    // Telegram is offered only to someone it would help.
    expect(openBeat(some).replies.map((r) => r.id)).toContain('ping');
    expect(openBeat(scene({ facts: { ...facts, telegramLinked: true }, ask: some.ask })).replies.map((r) => r.id)).not.toContain('ping');
  });

  it('a price waiting for a yes: its own clock, and what accepting starts', () => {
    const facts = person({ member: member({ requests: 1, lastRequest: { ...waitingRequest, status: 'QUOTED' }, liveQuote: { ref: 'QT-261201-0002', expiresAt: new Date(NOW.getTime() + 9 * MIN), held: true } }) });
    const s = scene({ facts });
    const open = openBeat(s);
    expect(open).toMatchObject({ id: 'ask.price', lines: ['I found you a price.', 'One price for the whole amount. Nothing is committed until you accept.'] });
    expect(open.facts[0]).toMatchObject({ label: 'Held until', value: '13:39 IST' });
    expect(replyBeat(s, 'after')!.beat.lines[0]).toBe('You send the USDT to the deal’s own escrow address.');
  });

  it('a newcomer asks how; someone who traded is offered the same again', () => {
    const fresh = openBeat(scene({ facts: person({ member: member({ requests: 1, lastRequest: { ...waitingRequest, status: 'WITHDRAWN', closedAt: NOW, waitingUntil: null } }) }) }));
    expect(fresh.replies.map((r) => r.id)).toEqual(['sell', 'buy', 'safe', 'fees']);
    const back = openBeat(scene({ facts: person({ lastSeenAt: NOW, member: member({ requests: 1, completed: 1, lastTrade: { ref: 'IX-261120-0001', direction: 'SELL_USDT', base: '1000', inr: '96400', rateMicro: micro('96.40'), completedAt: new Date(NOW.getTime() - 5 * 86_400_000) } }) }) }));
    expect(back.lines[0]).toBe('Last time you sold 1,000 USDT at ₹96.40.');
    expect(back.moves[0]).toMatchObject({ kind: 'GO', label: 'Same again', href: '/exchange?direction=sell&amount=1000' });
    expect(back.replies.map((r) => r.id)).toEqual(['safe', 'fees', 'less']);
  });

  it('what he may send is the person’s own switch, said in the dialogue', () => {
    const s = scene({ facts: person({ member: member({ requests: 1, lastRequest: { ...waitingRequest, status: 'WITHDRAWN', closedAt: NOW, waitingUntil: null } }) }) });
    expect(hearIn(s, 'stop messaging me')).toBe('less');
    // …and it is heard in the middle of a deal too: the person's own switch, wherever they say it.
    expect(hearsConsent('Stop messaging me')).toBe(true);
    expect(hearsConsent('what do you send me')).toBe(true);
    expect(hearsConsent('send me the receipt')).toBe(false);
    expect(consentBeat(scene({ deal: deal() })).moves.map((m) => m.kind === 'DO' && m.act.type)).toEqual(['CONSENT', 'CONSENT', 'CONSENT']);
    expect(replyBeat(s, 'less')!.beat.moves).toEqual([
      { kind: 'DO', label: 'Only what I started', act: { type: 'CONSENT', outreach: 'SERVICE' } },
      { kind: 'DO', label: 'Everything', act: { type: 'CONSENT', outreach: 'ALL' } },
      { kind: 'DO', label: 'Nothing outside the app', act: { type: 'CONSENT', outreach: 'NONE' } },
    ]);
  });
});

describe('the door to a person', () => {
  it('on a live deal it is the deal’s chat; elsewhere the desk — and it says when someone already has it', () => {
    expect(doorOf(scene({ deal: deal() }), 'It hasn’t arrived')).toMatchObject({ kind: 'DEAL', state: 'NONE', act: { type: 'CALL_PERSON', deal: 'IX-261201-0007', note: 'It hasn’t arrived' } });
    expect(doorOf(scene({ deal: deal({ support: 'CALLED' }) }))).toMatchObject({ kind: 'DEAL', state: 'CALLED', act: null });
    expect(doorOf(scene({ deal: deal({ support: 'JOINED' }) }))).toMatchObject({ state: 'JOINED', act: null });
    expect(doorOf(scene())).toMatchObject({ kind: 'DESK', state: 'NONE', act: { type: 'ASK_PERSON' } });
    expect(doorOf(scene({ question: { ref: 'RC-000012', status: 'OPEN' } }))).toMatchObject({ kind: 'DESK', state: 'OPEN', ref: 'RC-000012', act: null });
    // In the bot's chat there is no deal chat to tap into: the desk it is.
    expect(doorOf(scene({ deal: deal(), channel: 'TELEGRAM' }))).toMatchObject({ kind: 'DESK' });
  });

  it('what a person answered is said where the conversation opens — once, never in the middle of an exchange', () => {
    const s = scene({ deal: deal(), question: { ref: 'RC-000012', status: 'ANSWERED', question: 'Do you work on Sundays?', answer: 'Every day.' } });
    expect(openBeat(s).answered).toEqual({ ref: 'RC-000012', question: 'Do you work on Sundays?', answer: 'Every day.' });
    expect(replyBeat(s, 'paid')!.beat.answered).toBeNull();
    // Answered: the door is open again for the next question.
    expect(openBeat(scene({ question: { ref: 'RC-000012', status: 'ANSWERED', question: 'q', answer: 'a' } })).person).toMatchObject({ kind: 'DESK', state: 'NONE' });
    expect(openBeat(scene({ question: { ref: 'RC-000013', status: 'OPEN', question: 'q', answer: null } })).answered).toBeNull();
  });

  it('every beat carries it', () => {
    const s = scene({ deal: deal() });
    expect(openBeat(s).person.kind).toBe('DEAL');
    for (const o of scriptOf(s).options) expect(replyBeat(s, o.id)!.beat.person.title).toBeTruthy();
  });
});

describe('rules every script keeps', () => {
  const DEALS: DealFacts[] = [];
  for (const role of ['BUYER', 'SELLER'] as const) {
    for (const as of ['CLIENT', 'TRADER'] as const) {
      const base = { role, as, deposit: { state: 'NONE' as const, amount: null, exact: '500.000137' } };
      DEALS.push(
        deal({ ...base, step: 'ESCROW', turn: 'SELLER' }),
        deal({ ...base, step: 'ESCROW', turn: 'SELLER', deposit: { state: 'DETECTED', amount: '500.000137', exact: '500.000137' } }),
        deal({ ...base, step: 'PAY', turn: 'BUYER' }),
        deal({ ...base, step: 'PAY', turn: 'BUYER', payFinal: true }),
        deal({ ...base, step: 'CONFIRM', turn: 'SELLER', filedAt: at(-2) }),
        deal({ ...base, step: 'CONFIRM', turn: 'SELLER', filedAt: at(-50), dueBy: null, receiptLate: true }),
        deal({ ...base, step: 'CONFIRM', turn: 'INRP2P', dueBy: null, dispute: { ref: 'PD-000004', status: 'OPEN', buyerAnswered: false } }),
        deal({ ...base, step: 'RELEASE', turn: 'INRP2P', dueBy: null }),
        deal({ ...base, step: 'DONE', turn: null, dueBy: null, receipt: true }),
        deal({ ...base, step: 'REFUND', turn: 'INRP2P', dueBy: null, back: { status: 'WAITING', amount: '500.000137' }, closed: 'NOT_PAID_IN_TIME' }),
        deal({ ...base, step: 'CANCELLED', turn: null, dueBy: null, closed: 'NO_ESCROW' }),
        deal({ ...base, step: 'CANCELLED', turn: null, dueBy: null, closed: 'DECIDED_UNPAID', dispute: { ref: 'PD-000004', status: 'NOT_PAID', buyerAnswered: true } }),
        deal({ ...base, step: 'PAY', turn: 'BUYER', hold: true, dueBy: null }),
      );
    }
  }
  const beats = (s: Scene): Beat[] => [openBeat(s), ...scriptOf(s).options.map((o) => replyBeat(s, o.id)!.beat)];

  it('every figure said is one of the deal’s own', () => {
    for (const d of DEALS) {
      const s = scene({ deal: d });
      const known = new Set(['500', '48550', '500.000137', '10', '20', ...['13:42', '13:28', '12:40'].flatMap((t) => t.split(':'))]);
      for (const b of beats(s)) {
        for (const n of figures(b)) expect(known.has(n) || /^\d$/.test(n) || n === '261201' || n === '0007', `${b.id}: ${n} in “${beatText(b)}”`).toBe(true);
      }
    }
  });

  it('no line moves money, opens a dispute or accepts a price: those stay on the page', () => {
    for (const d of DEALS) {
      for (const b of beats(scene({ deal: d }))) {
        for (const m of b.moves) {
          if (m.kind === 'DO') expect(['CALL_PERSON', 'ASK_PERSON', 'STOP_LOOKING', 'CONSENT', 'SNOOZE']).toContain(m.act.type);
        }
      }
    }
  });

  it('nobody is ever told how a dispute will end, to share a secret, or to leave the platform', () => {
    for (const d of DEALS) {
      for (const b of beats(scene({ deal: d }))) {
        const t = beatText(b);
        expect(t, b.id).not.toMatch(/\b(otp|password|pin|seed phrase|private key)\b/i);
        expect(t, b.id).not.toMatch(/whatsapp|telegram me|call (him|her|them)|phone number/i);
        expect(t, b.id).not.toMatch(/you will (win|lose)|guarantee|100%|definitely|for sure/i);
      }
    }
  });

  it('a beat is short enough to be read: a lead, at most two more lines, a handful of replies', () => {
    for (const d of DEALS) {
      for (const b of beats(scene({ deal: d }))) {
        expect(b.lines.length, b.id).toBeGreaterThan(0);
        expect(b.lines.length, b.id).toBeLessThanOrEqual(3);
        expect(b.lines[0]!.length, `${b.id}: ${b.lines[0]}`).toBeLessThanOrEqual(78);
        expect(b.replies.length, b.id).toBeLessThanOrEqual(REPLIES_SHOWN);
        expect(b.visor.length, `${b.id}: ${b.visor}`).toBeLessThanOrEqual(5);
        expect(beatLabel(b.id)).toMatch(/^[A-Z_]{2,30}$/);
      }
    }
  });

  it('a reply once given is not offered again in its own answer', () => {
    const s = scene({ deal: deal() });
    expect(replyBeat(s, 'paid')!.beat.replies.map((r) => r.id)).not.toContain('paid');
  });

  it('a line from a scene that has moved on is simply not there', () => {
    expect(replyBeat(scene({ deal: deal({ step: 'CONFIRM', turn: 'SELLER' }) }), 'name')).toBeNull();
  });
});

describe('words', () => {
  it('a paragraph is said lead first', () => {
    expect(sentences('The rate is the market’s. Each deal shows its fee. Nothing else.')).toEqual(['The rate is the market’s.', 'Each deal shows its fee. Nothing else.']);
    expect(sentences('Today’s market: sell at ₹101.00, buy at ₹102.00 per USDT. Your firm price comes when you ask.')).toEqual(['Today’s market: sell at ₹101.00, buy at ₹102.00 per USDT.', 'Your firm price comes when you ask.']);
    expect(sentences('Any time.')).toEqual(['Any time.']);
  });

  it('a beat’s name fits the record', () => {
    expect(beatLabel('deal.pay.buyer>paid')).toBe('DEAL_PAY_BUYER_PAID');
    expect(beatLabel('RATE')).toBe('RATE');
    expect(beatLabel('step.add_destination>why')).toBe('STEP_ADD_DESTINATION_WHY');
    expect(beatLabel('deal.dispute.seller>evidence').length).toBeLessThanOrEqual(30);
    expect(beatLabel('7')).toBe('OTHER');
  });
});
