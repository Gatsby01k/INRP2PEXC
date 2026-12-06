/**
 * What Bhai says at the crease: one line a moment, in a bubble beside him. He has seen every way a P2P trade goes wrong —
 * the fake UTR, the chargeback, the frozen account, the "pay first, bro" — and he jokes about all of it. The joke is
 * always on the scammer, the bank's "technical issue" or the batter's own timing: never on a person for who they are.
 */

export type Moment =
  | 'six' | 'perfect' | 'four' | 'run' | 'bowled' | 'early' | 'blocked' | 'fire' | 'lastWicket' | 'wicketBack' | 'cleared' | 'short' | 'ton' | 'best' | 'firstScam';

const LINES: Readonly<Record<Moment, readonly string[]>> = {
  six: [
    'That’s left the chat. Like a scammer after “payment sent”.',
    'Out of the ground. Faster than a bank says “technical issue”.',
    'Into the stands. That one needs no escrow.',
    'SIX! UPI limit? What limit.',
    'Gone. Like the buyer who wanted to “pay outside the app”.',
    'That ball will need a passport now.',
  ],
  perfect: [
    'Perfect. Cleaner than a deal with a real UTR.',
    'Timed like a stablecoin. Zero wobble.',
    'Dead centre. Even the scammers stood up to clap.',
  ],
  four: [
    'Four. Settled faster than IMPS on a Sunday.',
    'To the rope before your OTP even arrived.',
    'Racing away like a seller who got paid twice.',
    'Four. No “under review” on that one.',
  ],
  run: [
    'Singles pay the rent.',
    'Small run, real UTR. I’ll take it.',
    'Slow, like a bank refund. But it came.',
  ],
  bowled: [
    'Bowled. Clean, like a scammer’s chat after the deal.',
    'Too late. Like the refund you’re still waiting for.',
    'Timber! Frozen faster than a P2P account.',
    'Missed it. Like your bank misses every SMS.',
  ],
  early: [
    'Too early. You paid before the coin was in escrow.',
    'Early swing. Classic “I already sent the money” energy.',
  ],
  blocked: [
    'Good leave. Never touch a fake UTR.',
    'Blocked. The scammer is now kindly crying.',
    'Escrow says no. You said no. Beautiful.',
    'Left it like a “pay first, bro” message.',
    'You didn’t touch it. Your bank account says thank you.',
  ],
  fire: [
    'On fire! The bank’s fraud team just noticed you.',
    'Hot hand. Even the scammers want your autograph.',
  ],
  lastWicket: ['Last wicket. Handle it like your last 500 rupees.'],
  wicketBack: ['Wicket back. Like a refund that actually came.'],
  cleared: ['Over cleared. Settled, signed, no disputes.', 'Chased. Like a buyer who pays on time — rare, beautiful.'],
  short: ['Short of the target. Like a seller who “forgot” the fees.'],
  ton: ['Hundred! The bank still says “under review”.', 'A hundred. Screenshot it — a real one, not edited.'],
  best: ['New best. Frame it. A real screenshot, not Paint.'],
  firstScam: ['Red ball = scam. Don’t touch it!'],
};

/** What swinging at each scam costs: a line for each, in `SCAMS` order (`@inrp2p/robot/super-over`). */
const SCAMMED: readonly string[] = [
  'A fake UTR. Now the bank is calling you, not him.',
  'Chargeback! Your money went on holiday without you.',
  'Frozen. Please visit your home branch. In person. With a reason.',
  'You paid first. Of course you did.',
  'You shared the OTP. I’m disappointed, not surprised.',
  'An edited screenshot. Made in Paint. And you fell for it.',
  'Paid from somebody else’s account. Now it’s everybody’s problem.',
  'Wrong network. Your USDT is now on a world tour.',
];

/** Bhai's lines, never the same one twice in a row for a moment. */
export function bhaiLines(random: () => number = Math.random): { line(moment: Moment): string; scammed(kind: number): string } {
  const last = new Map<Moment, number>();
  return {
    line(moment) {
      const pool = LINES[moment];
      if (pool.length === 1) return pool[0]!;
      let k = Math.floor(random() * pool.length);
      if (k === last.get(moment)) k = (k + 1) % pool.length;
      last.set(moment, k);
      return pool[k]!;
    },
    scammed(kind) {
      return SCAMMED[kind] ?? SCAMMED[0]!;
    },
  };
}
