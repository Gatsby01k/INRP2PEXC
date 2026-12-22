import { describe, expect, it } from 'vitest';
import type { ExchangeView } from '@inrp2p/portal';
import {
  BALLS, BLOCK_RUNS, EARLIEST_TAP, OPENING, PERFECT_RUNS, SCAMS, SCAMS_FROM, SCAM_NOTICE_MS, TONS, TRUE_SAMPLE, WICKETS, WINDOW, ball, dayLabel, daySeed, dayOf, delivery, isDay,
  isPerfect, isScam, isTap, judge, meet, multOf, nextTitle, openOver, paceOf, replay, scamsOn, targetOf, titleOf, tooTrue, verdict, wicketBack,
} from '@inrp2p/robot/super-over';
import { fits, onBoard } from '../src/app/(client)/_play/engine.ts';
import { arrivalOf, elapsed, playNote, searchingChip, waitingLead } from '../src/app/(client)/exchange/waiting.ts';

/**
 * SuperCricket with Bhai, played while a request waits. Two things are held here: the rules a tap is judged by — they
 * decide whether the game is fair and whether it ever ends — and what makes the game give way, which is the same reading
 * of the book the waiting stage itself leads with.
 */

describe('SuperCricket: a swing is judged by its distance from the ball', () => {
  it('dead on time is a six, wider is a four, then two, then one', () => {
    expect([0, 50, -50].map(judge)).toEqual([6, 6, 6]);
    expect([51, -51, 100, -100].map(judge)).toEqual([4, 4, 4, 4]);
    expect([101, -101, -160].map(judge)).toEqual([2, 2, 2]);
    expect([-161, -230].map(judge)).toEqual([1, 1]);
  });

  it('too early is the stumps; the latest swing that still counts is a two', () => {
    expect(judge(-(WINDOW.one + 1))).toBe('W');
    expect(judge(WINDOW.late)).toBe(2);
  });

  it('a perfect six is a six inside a much narrower window, and worth more', () => {
    expect(isPerfect(WINDOW.perfect) && isPerfect(-WINDOW.perfect)).toBe(true);
    expect(isPerfect(WINDOW.perfect + 1)).toBe(false);
    expect(WINDOW.perfect).toBeLessThan(WINDOW.six);
    expect(PERFECT_RUNS).toBeGreaterThan(6);
  });
});

describe('SuperCricket: the innings', () => {
  it('three boundaries in a row raise what a run is worth, up to five times', () => {
    expect([0, 1, 2, 3, 5, 6, 9, 12, 13, 40].map(multOf)).toEqual([1, 1, 1, 2, 2, 3, 4, 5, 5, 5]);
  });

  it('every over asks for more than the last, and soon for more than six plain sixes', () => {
    const targets = Array.from({ length: 40 }, (_, i) => targetOf(i + 1));
    expect(targets.slice(0, 4)).toEqual([6, 9, 12, 16]);
    for (let i = 1; i < targets.length; i++) expect(targets[i]!).toBeGreaterThan(targets[i - 1]!);
    expect(targetOf(7)).toBeLessThanOrEqual(BALLS * 6);
    expect(targetOf(8)).toBeGreaterThan(BALLS * 6);
    // Past the table it grows by itself, and past anything a batter can make: the innings ends.
    expect(targetOf(15)).toBe(201);
    expect(targetOf(40)).toBeGreaterThan(BALLS * PERFECT_RUNS * 5);
  });

  it('every over is quicker than the last, down to a floor a person can still see', () => {
    const pace = Array.from({ length: 40 }, (_, i) => paceOf(i + 1));
    expect(pace[0]).toBe(1);
    for (let i = 1; i < pace.length; i++) expect(pace[i]!).toBeLessThanOrEqual(pace[i - 1]!);
    expect(Math.min(...pace)).toBe(0.36);
  });

  it('a wicket comes back every fifth over, and only to a batter who has lost one', () => {
    expect([6, 11, 16].map((over) => wicketBack(over, WICKETS - 1))).toEqual([true, true, true]);
    expect([1, 2, 5, 7, 10].map((over) => wicketBack(over, 1))).toEqual([false, false, false, false, false]);
    expect(wicketBack(6, WICKETS)).toBe(false);
  });
});

describe('SuperCricket: the balls', () => {
  it('an innings is bowled the same way twice from the same seed, and differently from another', () => {
    const innings = (seed: number) => Array.from({ length: 30 }, (_, n) => delivery(seed, 1 + Math.floor(n / BALLS), n % BALLS));
    expect(innings(41)).toEqual(innings(41));
    expect(innings(41)).not.toEqual(innings(42));
  });

  it('the first over is plain length bowling with a ring that shows when to swing', () => {
    for (let ball = 0; ball < BALLS; ball++) {
      const d = delivery(7, 1, ball);
      expect(d).toMatchObject({ pitch: 0.62, curve: 0, turn: 0, guide: true });
      expect(d.flight).toBeGreaterThanOrEqual(969);
      expect(d.flight).toBeLessThanOrEqual(1071);
    }
    expect([0, 1, 2, 3, 4, 5].map((ball) => delivery(7, 2, ball).guide)).toEqual([true, true, true, false, false, false]);
    expect(delivery(7, 3, 0).guide).toBe(false);
  });

  it('however far an innings goes, a ball is in the air long enough to be played', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (let over = 1; over <= 40; over++) {
        for (let ball = 0; ball < BALLS; ball++) {
          const d = delivery(seed, over, ball);
          expect(d.flight).toBeGreaterThan(WINDOW.one);
          expect(d.wait).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('SuperCricket: an innings told by its swings (ADR 0048)', () => {
  it('a swing is a whole number of milliseconds from the ball, early at most two seconds, late no later than the last that counts', () => {
    for (const ok of [null, 0, -18, 120, EARLIEST_TAP]) expect(isTap(ok), String(ok)).toBe(true);
    for (const bad of [121, EARLIEST_TAP - 1, 1.5, '5', Number.NaN, undefined]) expect(isTap(bad), String(bad)).toBe(false);
  });

  it('a ball nobody swung at is the stumps, and only a six dead on time is the perfect one', () => {
    expect(meet(null)).toEqual({ result: 'W', perfect: false });
    expect(meet(0)).toEqual({ result: 6, perfect: true });
    expect(meet(WINDOW.perfect + 1)).toEqual({ result: 6, perfect: false });
    expect(meet(-(WINDOW.one + 1))).toEqual({ result: 'W', perfect: false });
    expect(meet(WINDOW.late)).toEqual({ result: 2, perfect: false });
  });

  it('is played again the way the scene plays it: runs worth more after three boundaries, and the over’s target met', () => {
    const over = replay(Array(BALLS).fill(0));
    // 9 + 9 + 9 at single worth, then three at double: the third boundary in a row doubles what the next is worth.
    expect(over).toMatchObject({ runs: 81, over: 2, i: 0, wickets: WICKETS, sixes: 6, perfects: 6, mult: 3, topMult: 3, balls: 6, out: false });
    expect(replay([])).toMatchObject({ runs: 0, over: 1, wickets: WICKETS, balls: 0, out: false });
  });

  it('ends at the last wicket, and nothing is bowled after it', () => {
    expect(replay([null, null, null])).toMatchObject({ runs: 0, wickets: 0, balls: 3, out: true });
    expect(() => replay([null, null, null, 0])).toThrow(RangeError);
    // The first over asks for six: six singles make it; five and a ball let through fall short, and cost a second wicket.
    expect(replay(Array(BALLS).fill(-200))).toMatchObject({ runs: 6, over: 2, wickets: WICKETS, out: false });
    expect(replay([-200, null, -200, -200, -200, -200])).toMatchObject({ runs: 5, over: 2, wickets: WICKETS - 2, out: false });
    // A swing later than the last that counts is the stumps.
    expect(replay([WINDOW.late + 1])).toMatchObject({ wickets: WICKETS - 1 });
  });

  it('calls an innings too true when its swings land closer together than a hand can', () => {
    expect(tooTrue(Array(TRUE_SAMPLE).fill(4))).toBe(true);
    expect(tooTrue(Array(TRUE_SAMPLE - 1).fill(4))).toBe(false);
    // A person: scattered by tens of milliseconds — and steadily early is still a person.
    const hand = Array.from({ length: 40 }, (_, k) => -60 + ((k * 37) % 61) - 30);
    expect(tooTrue(hand)).toBe(false);
    // The stumps and swings nowhere near the ball say nothing about the hand.
    expect(tooTrue([...Array(TRUE_SAMPLE - 1).fill(4), null, null, -1500])).toBe(false);
  });
});

describe('SuperCricket: a day’s balls (ADR 0048)', () => {
  it('a day is India’s: the balls change at midnight IST', () => {
    expect(dayOf(Date.parse('2026-12-06T18:29:59.999Z'))).toBe('2026-12-06');
    expect(dayOf(new Date('2026-12-06T18:30:00.000Z'))).toBe('2026-12-07');
    expect(dayOf(Date.parse('2026-12-05T18:30:00.000Z'))).toBe('2026-12-06');
  });

  it('knows a day when it sees one', () => {
    expect(isDay('2026-12-06')).toBe(true);
    for (const bad of ['2026-02-30', '2026-12-6', '06-12-2026', '2026-12-06T00:00', 20261206, null]) expect(isDay(bad), String(bad)).toBe(false);
  });

  it('names every day’s balls with a seed of its own, the same for everybody who bats that day', () => {
    const days = Array.from({ length: 731 }, (_, k) => new Date(Date.UTC(2026, 0, 1) + k * 86_400_000).toISOString().slice(0, 10));
    const seeds = days.map(daySeed);
    expect(new Set(seeds).size).toBe(days.length);
    for (const s of seeds) expect(Number.isInteger(s) && s >= 0 && s < 2 ** 31, String(s)).toBe(true);
    expect(daySeed('2026-12-06')).toBe(daySeed('2026-12-06'));
    const today = daySeed('2026-12-06');
    expect(delivery(today, 3, 2)).toEqual(delivery(today, 3, 2));
    expect(Array.from({ length: 6 }, (_, b) => delivery(today, 4, b + 1))).not.toEqual(Array.from({ length: 6 }, (_, b) => delivery(daySeed('2026-12-07'), 4, b + 1)));
  });

  it('says a day the way the page and a friend’s line do', () => {
    expect(dayLabel('2026-12-06')).toBe('Sun 6 Dec');
    expect(dayLabel('2027-01-01')).toBe('Fri 1 Jan');
  });

  it('bowls every day before the scams exactly as it was bowled: an innings on the table is counted from these balls', () => {
    const seed = daySeed('2026-12-06');
    expect(delivery(seed, 1, 0)).toEqual({ flight: 1053, wait: 641, pitch: 0.62, curve: 0, turn: 0, guide: true, scam: null });
    expect(delivery(seed, 2, 3)).toEqual({ flight: 934, wait: 1091, pitch: 0.62, curve: 0, turn: 0, guide: false, scam: null });
    expect(delivery(seed, 4, 5)).toEqual({ flight: 1151, wait: 1074, pitch: 0.55, curve: 0, turn: 0.13, guide: false, scam: null });
    expect(delivery(seed, 9, 2)).toEqual({ flight: 539, wait: 811, pitch: null, curve: 0, turn: 0, guide: false, scam: null });
  });
});

describe('SuperCricket: scam balls (ADR 0049)', () => {
  const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  it('are bowled from their first day on, and never on a day before it', () => {
    expect(scamsOn(SCAMS_FROM)).toBe(true);
    expect(scamsOn('2027-03-01')).toBe(true);
    expect(scamsOn(dayBefore(SCAMS_FROM))).toBe(false);
    expect(scamsOn(null)).toBe(false);
    expect(scamsOn(undefined)).toBe(false);
  });

  it('none in the first over, one in the second — never its first ball — then more each over, and none twice running before the sixth', () => {
    for (let seed = 1; seed <= 400; seed++) {
      expect(Array.from({ length: BALLS }, (_, b) => isScam(seed, 1, b))).not.toContain(true);
      const second = Array.from({ length: BALLS }, (_, b) => isScam(seed, 2, b));
      expect(second.filter(Boolean)).toHaveLength(1);
      expect(second[0]).toBe(false);
      for (let over = 3; over < 6; over++) for (let b = 1; b < BALLS; b++) expect(isScam(seed, over, b) && isScam(seed, over, b - 1)).toBe(false);
    }
    const share = (over: number) => {
      let n = 0;
      for (let seed = 1; seed <= 2000; seed++) for (let b = 0; b < BALLS; b++) n += isScam(seed, over, b) ? 1 : 0;
      return n / (2000 * BALLS);
    };
    expect(share(3)).toBeLessThan(share(8));
    // However far an innings goes, most balls are still there to be hit.
    expect(share(30)).toBeLessThan(0.33);
  });

  it('a scam is the very ball it would have been, until it shows itself — late, but never later than a hand can hold back', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (let over = 1; over <= 30; over++) {
        for (let b = 0; b < BALLS; b++) {
          const plain = delivery(seed, over, b);
          const d = delivery(seed, over, b, true);
          expect({ ...d, guide: plain.guide, scam: null }).toEqual(plain);
          expect(d.scam !== null).toBe(isScam(seed, over, b));
          if (!d.scam) continue;
          expect(SCAMS[d.scam.kind]).toBeDefined();
          expect(d.scam.shows).toBeGreaterThanOrEqual(SCAM_NOTICE_MS);
          // No ring tells the batter when to swing at a ball that must not be swung at.
          expect(d.guide).toBe(false);
          // The first is shown from the bowler's hand; later ones show themselves further into the flight.
          if (over === 2) expect(d.scam.shows).toBeGreaterThanOrEqual(d.flight);
        }
      }
    }
  });

  it('left alone, a scam is blocked: worth a four, and a boundary in the run; swung at, however well, it is a wicket', () => {
    expect(meet(null, true)).toEqual({ result: 'B', perfect: false });
    for (const tap of [0, -40, WINDOW.late, EARLIEST_TAP]) expect(meet(tap, true)).toEqual({ result: 'W', perfect: false });
    const fresh = openOver(OPENING);
    expect(ball(fresh, null, true)).toMatchObject({ runs: BLOCK_RUNS, streak: 1, blocked: 1, scammed: 0, wickets: WICKETS, i: 1 });
    const hot = { ...fresh, streak: 3, mult: 2 };
    expect(ball(hot, null, true)).toMatchObject({ runs: BLOCK_RUNS * 2, streak: 4, mult: 2 });
    expect(ball(hot, 0, true)).toMatchObject({ runs: 0, wickets: WICKETS - 1, streak: 0, mult: 1, scammed: 1, blocked: 0 });
  });

  it('an innings is counted with its day’s scams; a day before them is counted as it always was', () => {
    const day = SCAMS_FROM;
    const seed = daySeed(day);
    const second = Array.from({ length: BALLS }, (_, b) => isScam(seed, 2, b));
    // An over of sixes, then one more over of sixes with its scam left alone.
    const left = [...Array<number>(BALLS).fill(0), ...second.map((scam) => (scam ? null : 0))];
    expect(replay(left, day)).toMatchObject({ over: 3, wickets: WICKETS, blocked: 1, scammed: 0, out: false });
    // The same swings on a day without scams: that ball let through is the stumps.
    expect(replay(left, dayBefore(day))).toEqual(replay(left));
    expect(replay(left, dayBefore(day))).toMatchObject({ wickets: WICKETS - 1, blocked: 0 });
    // Hit on time, the scam still takes a wicket.
    const touched = left.map((tap, k) => (k >= BALLS && second[k - BALLS] ? 0 : tap));
    expect(replay(touched, day)).toMatchObject({ wickets: WICKETS - 1, blocked: 0, scammed: 1 });
  });
});

describe('SuperCricket: what a score makes of its batter', () => {
  it('a title for every best, and the next one to play for', () => {
    expect([0, 74, 75, 199, 200, 400, 750, 1500, 9000].map(titleOf)).toEqual([
      'Gully batter', 'Gully batter', 'Club batter', 'Club batter', 'District batter', 'State batter', 'India batter', 'Legend', 'Legend',
    ]);
    expect(nextTitle(74)).toEqual([75, 'Club batter']);
    expect(nextTitle(1500)).toBeNull();
  });

  it('Bhai’s line after an innings', () => {
    expect(verdict({ runs: 100, best: 100, fresh: true })).toBe('Club batter now. 100 more runs make you a District batter.');
    expect(verdict({ runs: 399, best: 399, fresh: true })).toBe('District batter now. 1 more run makes you a State batter.');
    expect(verdict({ runs: 400, best: 400, fresh: true })).toBe('State batter now. 350 more runs make you an India batter.');
    expect(verdict({ runs: 1600, best: 1600, fresh: true })).toBe('Legend. Nobody bats like this.');
    expect(verdict({ runs: 0, best: 120, fresh: false })).toBe('A duck. I have seen worse.');
    expect(verdict({ runs: 120, best: 120, fresh: false })).toBe('Level with your best. One more.');
    expect(verdict({ runs: 80, best: 120, fresh: false })).toBe('40 short of your best. One more.');
  });

  it('the board calls every hundred it has a word for, in order', () => {
    const at = TONS.map(([runs]) => runs);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(TONS[0]).toEqual([100, 'CENTURY!']);
  });
});

type Request = NonNullable<ExchangeView['request']>;
type Peer = NonNullable<Request['peer']>;

const NOW = Date.parse('2026-12-06T09:00:00.000Z');
const waiting: Request = {
  ref: 'RQ-261206-0003', direction: 'SELL_USDT', fixedSide: 'BASE', amount: '1000.000000', currency: 'USDT', targetRate: '102.500000',
  destination: 'HDFC Bank •••• 8219', status: 'OPEN', statusReason: null, noPrice: false,
  waitingUntil: '2026-12-07T08:58:00.000Z', readyNow: null,
  waiting: { since: '2026-12-06T08:58:55.000Z', until: '2026-12-07T08:58:00.000Z', on: 'TRADERS', tradersTold: 2, tradersOnline: 1, waitHours: 24, heldLapses: 0, ahead: 0, readyNowUsdt: null },
  createdAt: '2026-12-06T08:58:00.000Z', gatheringUntil: null, canReprice: false, peer: null, bazaar: null,
};
const meeting: NonNullable<Peer['meeting']> = {
  ref: 'PM-261206-0001', role: 'MAKER', halfway: false, status: 'WAITING_MAKER', rate: '102.500000', base: '1000.000000', inr: '102500.00', network: '0.500000',
  yesAt: '2026-12-06T08:59:00.000Z', yesUntil: '2026-12-06T09:59:00.000Z', orderRef: null, tradeRef: null,
};
const deal = { base: '1000.000000', inr: '102300.00', network: '0.500000' };
const withPeer = (peer: Partial<Peer>): Request => ({ ...waiting, peer: { enabled: true, offer: null, meeting: null, paused: false, ...peer } });

describe('the wait, as the stage and the game read it', () => {
  it('says how long it has been looking', () => {
    expect([0, 42_000, 725_000, 3_600_000, 4_330_000].map(elapsed)).toEqual(['0:00', '0:42', '12:05', '1 h 0 min', '1 h 12 min']);
    expect(searchingChip(waiting, NOW)).toBe('Searching · 1:05');
    expect(searchingChip({ ...waiting, waiting: { ...waiting.waiting!, on: 'MARKET' } }, NOW)).toBe('Prices paused · 1:05');
  });

  it('a plain search has nothing to act on, so a game may go on', () => {
    expect(waitingLead(waiting).actionable).toBeNull();
    expect(waitingLead(withPeer({})).actionable).toBeNull();
  });

  it('another client who took this one’s price is something to act on; this client’s own yes is not', () => {
    expect(waitingLead(withPeer({ meeting })).actionable).toBe('maker:PM-261206-0001');
    const asked = waitingLead(withPeer({ meeting: { ...meeting, role: 'TAKER' } }));
    expect(asked.meeting?.role).toBe('TAKER');
    expect(asked.actionable).toBeNull();
    // A meeting that has started or ended is not the stage's any more.
    expect(waitingLead(withPeer({ meeting: { ...meeting, status: 'STARTED' } })).meeting).toBeNull();
  });

  it('a price to take leads, then the middle, then a price close by — and a pause hides them all', () => {
    expect(waitingLead(withPeer({ offer: ready })).actionable).toBe('ready:102.300000');
    expect(waitingLead(withPeer({ offer: near })).actionable).toBe('near:102.100000');
    expect(waitingLead(withPeer({ offer: { ...near, middle: { rate: '102.300000', deal } } })).actionable).toBe('middle:102.300000');
    expect(waitingLead(withPeer({ offer: ready, paused: true }))).toMatchObject({ paused: true, ready: null, actionable: null });
    // A meeting leads over any other client's price.
    expect(waitingLead(withPeer({ offer: ready, meeting })).actionable).toBe('maker:PM-261206-0001');
  });

  it('a part of the amount a trader holds ready is offered only when it is less than asked, in USDT, with the market there', () => {
    const holds = (usdt: string | null, over: Partial<Request> = {}): Request => ({ ...waiting, ...over, waiting: { ...waiting.waiting!, readyNowUsdt: usdt } });
    expect(waitingLead(holds('400.000000')).readyNow).toBe('400.000000');
    expect(waitingLead(holds(null)).readyNow).toBeNull();
    expect(waitingLead(holds('1000.000000')).readyNow).toBeNull();
    expect(waitingLead(holds('400.000000', { currency: 'INR', fixedSide: 'QUOTE', amount: '100000.00' })).readyNow).toBeNull();
    expect(waitingLead({ ...holds('400.000000'), waiting: { ...waiting.waiting!, readyNowUsdt: '400.000000', on: 'MARKET' } }).readyNow).toBeNull();
    expect(waitingLead({ ...holds('400.000000'), peer: withPeer({ meeting }).peer }).readyNow).toBeNull();
  });
});

const view = (over: Partial<ExchangeView> = {}): ExchangeView => ({
  destinations: { banks: [], wallets: [] } as unknown as ExchangeView['destinations'], request: waiting, quote: null, openTradeRef: null, makerDealRef: null, ...over,
});
const quote = { ref: 'Q-261206-0009' } as NonNullable<ExchangeView['quote']>;
const priced: Request = { ...waiting, status: 'QUOTED', waitingUntil: null, waiting: null };
const buying: Partial<Request> = { direction: 'BUY_USDT' };
const ready = { kind: 'READY' as const, rate: '102.300000', deal, otherAmountUsdt: '1000', middle: null };
const near = { kind: 'NEAR' as const, rate: '102.100000', deal: null, otherAmountUsdt: '800', middle: null };

describe('what a game over the wait says about it', () => {
  it('the search, and Bhai’s word that it goes on', () => {
    expect(playNote(waiting, NOW)).toEqual({ chip: 'Searching · 1:05', promise: 'I keep looking. The moment a buyer comes, the game stops.' });
    expect(playNote({ ...waiting, ...buying }, NOW).promise).toBe('I keep looking. The moment a seller comes, the game stops.');
  });

  it('whom the client waits for, once it has said yes to another client’s price', () => {
    expect(playNote(withPeer({ meeting: { ...meeting, role: 'TAKER' } }), NOW)).toEqual({ chip: 'Waiting for the buyer', promise: 'The moment the buyer says yes, the game stops.' });
  });

  it('a market that is paused, and a price being put together', () => {
    expect(playNote({ ...waiting, waiting: { ...waiting.waiting!, on: 'MARKET' } }, NOW)).toEqual({ chip: 'Prices paused · 1:05', promise: 'I keep watching. The moment your price comes, the game stops.' });
    expect(playNote({ ...waiting, waitingUntil: null, waiting: null }, NOW)).toEqual({ chip: null, promise: 'The moment your price comes, the game stops.' });
    expect(playNote(null, NOW).chip).toBeNull();
  });
});

describe('what a game on the waiting stage stops for', () => {
  it('goes on while the search does, and while a price is being put together', () => {
    expect(arrivalOf(view(), false)).toBeNull();
    expect(arrivalOf(view({ request: withPeer({}) }), false)).toBeNull();
    // This client's own yes, waiting for the other's start; a pause after a missed meeting.
    expect(arrivalOf(view({ request: withPeer({ meeting: { ...meeting, role: 'TAKER' } }) }), false)).toBeNull();
    expect(arrivalOf(view({ request: withPeer({ offer: ready, paused: true }) }), false)).toBeNull();
    // Prices being gathered; a price that ran out before the search took the request back.
    expect(arrivalOf(view({ request: { ...waiting, waitingUntil: null, waiting: null } }), false)).toBeNull();
    expect(arrivalOf(view({ request: priced, quote }), false)).toBeNull();
  });

  it('stops for a firm price', () => {
    expect(arrivalOf(view({ request: priced, quote }), true)).toEqual({ key: 'quote:Q-261206-0009', board: ['PRICE IS HERE'], title: 'Your price is here', move: 'See the price', href: null });
  });

  it('stops for the deal itself, and its button opens the deal’s own page', () => {
    expect(arrivalOf(view({ request: { ...priced, status: 'WITHDRAWN' }, makerDealRef: 'TO-261206-0004' }), false)).toMatchObject({ key: 'deal:TO-261206-0004', title: 'Your deal has started', move: 'Open the deal', href: '/deals/TO-261206-0004' });
    expect(arrivalOf(view({ request: { ...priced, status: 'WITHDRAWN' }, openTradeRef: 'TR-261206-0002' }), false)).toMatchObject({ key: 'trade:TR-261206-0002', title: 'Your deal has started', move: 'Open the deal', href: '/trades/TR-261206-0002' });
  });

  it('stops for another client, in the stage’s own words', () => {
    expect(arrivalOf(view({ request: withPeer({ meeting }) }), false)).toEqual({ key: 'maker:PM-261206-0001', board: ['buyer IS HERE', 'buyer HERE'], title: 'A buyer took your price', move: 'Go to the deal', href: null });
    expect(arrivalOf(view({ request: withPeer({ meeting: { ...meeting, halfway: true } }) }), false)?.title).toBe('A buyer meets you in the middle');
    expect(arrivalOf(view({ request: { ...withPeer({ meeting }), ...buying } }), false)?.title).toBe('A seller took your price');
    expect(arrivalOf(view({ request: withPeer({ offer: ready }) }), false)).toMatchObject({ key: 'ready:102.300000', title: 'A buyer is ready', move: 'See the price' });
    expect(arrivalOf(view({ request: withPeer({ offer: near }) }), false)).toMatchObject({ key: 'near:102.100000', title: 'A buyer is close to your price', move: 'Have a look' });
    expect(arrivalOf(view({ request: withPeer({ offer: { ...near, middle: { rate: '102.300000', deal } } }) }), false)?.key).toBe('middle:102.300000');
  });

  it('stops for a part a trader can take now — unless the stage is paused and does not offer it', () => {
    const part: Request = { ...waiting, waiting: { ...waiting.waiting!, readyNowUsdt: '400.000000' } };
    expect(arrivalOf(view({ request: part }), false)).toMatchObject({ key: 'now:400.000000', title: 'A trader can take part of it now', move: 'Have a look' });
    expect(arrivalOf(view({ request: { ...part, peer: withPeer({ paused: true }).peer } }), false)).toBeNull();
  });

  it('stops when the search itself has ended', () => {
    const over = { key: 'over', board: ['SEARCH ENDED'], title: 'The search has ended', move: 'Back to my request', href: null };
    expect(arrivalOf(view({ request: { ...priced, status: 'DECLINED' } }), false)).toEqual(over);
    expect(arrivalOf(view({ request: { ...priced, status: 'WITHDRAWN' } }), false)).toEqual(over);
    expect(arrivalOf(view({ request: null }), false)).toEqual(over);
  });

  it('says each of them in words the LED board has room for', () => {
    const all = [
      view({ request: priced, quote }), view({ makerDealRef: 'TO-261206-0004' }), view({ openTradeRef: 'TR-261206-0002' }), view({ request: null }),
      view({ request: withPeer({ meeting }) }), view({ request: { ...withPeer({ meeting }), ...buying } }),
      view({ request: withPeer({ offer: ready }) }), view({ request: { ...withPeer({ offer: ready }), ...buying } }),
      view({ request: withPeer({ offer: near }) }), view({ request: { ...withPeer({ offer: near }), ...buying } }),
      view({ request: { ...waiting, waiting: { ...waiting.waiting!, readyNowUsdt: '400.000000' } } }),
    ].map((v) => arrivalOf(v, true));
    expect(all.every((a) => a !== null)).toBe(true);
    for (const a of all) expect(onBoard(fits(...a!.board)), a!.board.join(' / ')).toBe(true);
    expect(fits('seller IS HERE', 'seller HERE')).toBe('seller HERE');
    expect(fits('buyer IS HERE', 'buyer HERE')).toBe('buyer IS HERE');
  });
});
