import { type Intent, ruleAnswer } from './answer.ts';
import { amountWords, inrWords, istTime, istWhen, rateWords, usdtWords } from './format.ts';
import type { Act, Beat, BeatFact, BeatTone, DealFacts, Move, PersonDoor, Reply, Scene } from './scene.ts';

/**
 * The dialogue (ADR 0041): what Bhai says to a person in exactly their spot, what that person is likely to say back —
 * in their own voice — and what he then says and does. Not a chat and not a FAQ: a script per situation, written
 * against the record, where every line ends in the worry settled — a fact of record, a move he makes for them, or a
 * person brought in already knowing the story.
 *
 * Pure over the scene. Every figure is one of record (an amount, a clock, a reference); every promise is something the
 * exchange does by itself. Bhai never says how a dispute will be decided — only how INRP2P decides one — and never
 * offers a move that touches money: paying, confirming, disputing and accepting stay on the page's own controls.
 */

interface Line {
  readonly tone: BeatTone;
  readonly visor: string;
  readonly lines: readonly string[];
  readonly facts?: readonly BeatFact[];
  readonly moves?: readonly Move[];
}

interface Option {
  readonly id: string;
  /** The person's line, in the first person. */
  readonly say: string;
  /** What the same thing sounds like typed — English and the Hinglish people use. Tried in the script's order. */
  readonly hear?: RegExp;
  readonly then: Line;
  /** Heard when typed, never offered: rare, or alarming to suggest. */
  readonly quiet?: boolean;
}

export interface Script {
  /** The situation: `deal.pay.buyer`, `ask.waiting`, `rest`. */
  readonly id: string;
  readonly open: Line;
  readonly options: readonly Option[];
}

/** How many lines the person is offered at once: enough to cover the spot, few enough to read at a glance. */
export const REPLIES_SHOWN = 4;

const clock = (iso: string) => istTime(new Date(iso));
const line = (tone: BeatTone, visor: string, ...lines: string[]): Line => ({ tone, visor, lines });
const go = (label: string, href: string): Move => ({ kind: 'GO', label, href });
const act = (label: string, a: Act): Move => ({ kind: 'DO', label, act: a });

/** A paragraph as he says it: its first sentence is what matters, the rest follows quieter. */
export function sentences(text: string): string[] {
  const [lead = '', ...rest] = text.split(/(?<=[.!?])\s+/);
  return rest.length > 0 ? [lead, rest.join(' ')] : [lead];
}

/** One of the general answers (`ruleAnswer`) as a line of the dialogue: the same words wherever it is asked. */
function general(scene: Scene, intent: Intent, visor: string): Line {
  const a = ruleAnswer(intent, scene.facts, scene.world, scene.brief, scene.ask?.readyNowUsdt ?? null);
  return { tone: 'calm', visor, lines: sentences(a?.text ?? ''), moves: a?.action ? [go(a.action.label, a.action.href)] : [] };
}

/** Where Bhai reaches this person outside the conversation. */
export function reachOf(scene: Scene): string {
  const f = scene.facts;
  if (scene.channel === 'TELEGRAM') return f?.telegramLinked ? 'here on Telegram' : 'in this chat';
  if (!f) return 'here';
  return f.telegramLinked ? 'here and on Telegram' : f.push ? 'here and in this browser' : f.email ? 'here and by email' : 'here';
}

// What people type, by what they mean ---------------------------------------------------------------------------------

const HEAR = {
  paid: /\b(i(?:'ve| have)? paid|already paid|paid (?:it|already|the|him|her|them)|payment (?:is |was )?(?:done|sent|made|completed?)|(?:sent|transferred) the (?:money|rupees|payment|amount)|pay kar (?:diya|di|chuka)|paise? (?:bhej|de|daal) (?:diye?|diya|di)|payment kar di(?:ya)?|paisa bhej diya)\b/,
  notArrived: /\b(not (?:yet )?(?:received|arrived|credited|come|reflect(?:ed|ing)?)|didn'?t (?:get|receive|arrive|come)|did not (?:get|receive|arrive)|haven'?t (?:got|received)|hasn'?t (?:arrived|come)|nahi (?:aaya|aaye|mila|mile)|no credit|paise nahi)\b/,
  howLong: /\b(how long|how much time|kitna time|kitni der|kab tak|how fast|how soon|when will)\b/,
  out: /\b(cancel|changed? my mind|don'?t want (?:it|this|to)|nahi chahiye|back out|want out|leave (?:this|the) deal|rehne do)\b/,
  nameDiffers: /\b(?:name|naam)\b.{0,40}\b(?:differ\w*|wrong|another|other|not (?:the )?same|mismatch|alag|galat|someone else)|\b(?:different|wrong|another|galat|alag|other) (?:name|naam)\b/,
  failed: /\b(fail(?:ed|ing|s)?|declined?|pending|not going through|limit (?:exceeded|reached|over)|server (?:down|error)|upi (?:is )?(?:down|not working)|bank (?:is )?down)\b/,
  noTime: /\b(?:can'?t|cannot|won'?t|unable to|not able to)\b.{0,30}\b(?:in time|on time|pay|send|make it)\b|\b(?:more time|extend|running late|der ho|time nahi)\b/,
  otherAccount: /\b(?:another|other|different|friend'?s?|wife'?s?|husband'?s?|brother'?s?|father'?s?|mother'?s?|someone else'?s?|third[- ]party|dusre|kisi aur) (?:ke )?(?:bank )?(?:account|a\/c|upi|number|khata)\b/,
  wrongAmount: /\b(?:wrong|different|less|more|extra|short|galat|kam|zyada) (?:amount|paisa|paise|rupees|inr|usdt)\b|\bamount (?:is |was )?(?:wrong|different|less|more|short)\b|\b(?:under|over)paid\b/,
  wrongRef: /\b(?:wrong|galat|mistake|typo)\b.{0,30}\b(?:utr|ref|reference)\b|\b(?:utr|ref|reference)\b.{0,30}\b(?:wrong|galat|mistake|typo)\b/,
  silent: /\b(not (?:answering|replying|responding)|no (?:reply|response|answer)|ignoring me|is silent|jawab nahi|reply nahi)\b/,
  evidence: /\b(what (?:should|do|can) i (?:send|upload|attach|provide|give|show)|what proof|which proof|proof|evidence|saboot)\b/,
  lose: /\b(lose|lost|losing|will i get (?:it|my)|doob|gaya paisa)\b/,
  whereUsdt: /\b(?:where|kahan|kaha)\b.{0,30}\busdt\b|\busdt\b.{0,40}\b(?:not|nahi|hasn'?t|haven'?t|didn'?t)\b|\bnot in my wallet\b|\bwallet (?:is )?empty\b/,
  network: /\b(erc[- ]?20|bep[- ]?20|bsc|ethereum|polygon|solana|wrong (?:network|chain)|galat network|other network)\b/,
  releaseFirst: /\brelease\b.{0,20}\b(?:first|before|pehle)\b|\bpehle release\b/,
  screenshot: /\b(screenshot|screen shot|photo of|sent (?:me )?(?:a )?(?:pic|picture|image)|sms)\b/,
  early: /\b(?:already|pehle hi)\b.{0,20}\b(?:arrived|received|came|credited|aa gaya|mil gaya)\b|\b(?:money|rupees|payment|paise) (?:has |have )?(?:arrived|came|come|landed|credited)\b|\baa gaya\b|\bmil gaya\b/,
  mistake: /\b(?:by mistake|galti se|accidentally|wrongly)\b.{0,40}\b(?:confirm\w*|release\w*)\b|\b(?:confirm\w*|release\w*)\b.{0,40}\b(?:by mistake|galti|accident\w*)\b/,
  sure: /\b(how (?:do|can|will) i (?:know|check|verify|be sure)|really (?:there|arrived)|kaise pata)\b/,
  why: /\b(why|kyu|kyun|kyon|reason)\b/,
  stop: /\b(stop (?:looking|searching|it)|cancel (?:my |the )?(?:request|search)|withdraw|band karo|leave it)\b/,
  telegram: /\b(telegram|notify me|ping me|alert me|let me know|tell me when|bata dena)\b/,
  after: /\b(what (?:happens|next|now)|then what|after (?:i )?accept|aage kya)\b/,
  good: /\b(good (?:price|rate)|fair|best (?:price|rate)|better (?:price|rate)|sahi rate|accha rate)\b/,
  again: /\b(again|once more|same again|repeat|dobara|phir se)\b/,
  less: /\b(stop (?:writing|messaging|texting|sending)|don'?t (?:write|message|text|send)|no (?:more )?(?:messages|notifications)|what (?:you|do you) send|quiet|unsubscribe|message mat)\b/,
  notNow: /\b(not now|later|baad mein|abhi nahi|skip)\b/,
  sentUsdt: /\b(?:i(?:'ve| have)? sent|already sent|sent (?:it|the usdt|usdt)|bhej diya|transfer(?:red)? (?:it|the usdt|usdt))\b/,
  notShowing: /\b(not (?:showing|visible|detected|seen|reflect\w*)|doesn'?t show|isn'?t showing|nahi dikh)\b/,
} as const;

const both = (a: RegExp, b: RegExp): RegExp => new RegExp(`(?:${a.source})|(?:${b.source})`);

// The door to a person -----------------------------------------------------------------------------------------------

/** How a person at INRP2P is reached from here — one door, wherever the conversation stands. */
export function doorOf(scene: Scene, said: string | null = null): PersonDoor {
  const d = scene.deal;
  const reach = reachOf(scene);
  if (d && d.chatOpen && scene.channel === 'APP') {
    if (d.support === 'JOINED') return { kind: 'DEAL', state: 'JOINED', ref: d.ref, title: 'A person from INRP2P is in the chat', detail: 'Write to them in the deal’s chat.', act: null };
    if (d.support === 'CALLED') return { kind: 'DEAL', state: 'CALLED', ref: d.ref, title: 'A person is on the way', detail: 'They join the deal’s chat. The escrow stays as it is.', act: null };
    return {
      kind: 'DEAL', state: 'NONE', ref: d.ref, title: 'Bring a person in', detail: 'INRP2P joins this deal’s chat. The deal’s clock keeps running.',
      act: { type: 'CALL_PERSON', deal: d.ref, as: d.as, note: (said ?? '').slice(0, 300) },
    };
  }
  const q = scene.question;
  if (q?.status === 'OPEN') return { kind: 'DESK', state: 'OPEN', ref: q.ref, title: `A person has your question · ${q.ref}`, detail: `The answer comes ${reach}.`, act: null };
  return { kind: 'DESK', state: 'NONE', ref: null, title: 'Ask a person', detail: `Someone at INRP2P answers ${reach}.`, act: { type: 'ASK_PERSON', note: (said ?? '').slice(0, 300) } };
}

/** The move that brings a person into this deal, said as the person's own words. */
const person = (scene: Scene, d: DealFacts, note: string, label = 'Bring a person in'): Move[] => {
  const door = doorOf(scene, note);
  return door.act ? [act(label, door.act)] : [go('Open the deal’s chat', `${d.href}#deal-chat`)];
};

// A deal: the buyer ---------------------------------------------------------------------------------------------------

function buyerScript(scene: Scene, d: DealFacts): Script {
  const usdt = usdtWords(d.usdt);
  const inr = inrWords(d.inr);
  const due = d.dueBy ? clock(d.dueBy) : null;
  const until = (label: string): BeatFact[] => (d.dueBy ? [{ label, value: clock(d.dueBy), until: d.dueBy }] : []);
  const deal = go('Open the deal', d.href);

  switch (d.step) {
    case 'ESCROW':
      return {
        id: 'deal.escrow.buyer',
        open: { ...line('guard', 'WAIT', 'Don’t pay yet.', `The seller is locking ${usdt} in escrow first. You pay only once I hold it.`), facts: until('Seller has until') },
        options: [
          { id: 'long', say: 'How long does this take?', hear: HEAR.howLong, then: line('calm', 'WAIT', due ? `The seller has until ${due}.` : 'Not long — the seller is on it.', 'If the USDT isn’t locked by then, the deal closes by itself and nothing is taken from you.') },
          { id: 'now', say: 'Can I pay now to save time?', hear: /\bpay (?:now|first|early|already)\b|\bsave time\b/, then: line('guard', 'WAIT', 'No — not before the USDT is locked.', 'A payment made now has no escrow behind it. The seller’s account appears on the deal the moment it is safe.') },
          { id: 'paid', say: 'I already paid', hear: HEAR.paid, quiet: true, then: { ...line('alert', 'STOP', 'You paid before the escrow was locked?', 'Don’t send anything more. A person looks at it with you — have your bank’s reference ready.'), moves: person(scene, d, 'I paid before the escrow was locked') } },
          { id: 'out', say: 'I changed my mind', hear: HEAR.out, then: line('calm', 'OK', 'Then simply don’t pay.', 'Nothing of yours is in this deal. It closes by itself when its time runs out.') },
        ],
      };
    case 'PAY':
      return {
        id: 'deal.pay.buyer',
        open: d.payFinal
          ? { ...line('guard', 'LAST', 'Your time is up — these are the final minutes.', 'Paid already? Enter the bank reference on the deal now. Not paid? Don’t pay any more.'), facts: until('Closes at'), moves: [deal] }
          : { ...line('calm', 'PAY', `${usdt} is locked. Safe to pay now.`, `Exactly ${inr}, in one payment, from your own account. Then enter the bank reference on the deal.`), facts: until('Pay by'), moves: [deal] },
        options: [
          { id: 'paid', say: 'I’ve paid — what now?', hear: HEAR.paid, then: { ...line('calm', 'UTR', 'Enter the bank reference (UTR) on the deal.', 'That is what starts the seller’s check. Until you do, nobody knows you paid, and your clock keeps running.'), moves: [go('Enter the reference', d.href)] } },
          { id: 'name', say: 'My bank shows a different name', hear: HEAR.nameDiffers, then: { ...line('guard', 'STOP', 'Stop — don’t send it.', 'The account must be in the seller’s own name, as the deal shows it. Report the name you see on the deal, and it moves to the seller’s bank account instead.'), moves: [go('Report the name', d.href)] } },
          { id: 'failed', say: 'My payment failed or is pending', hear: HEAR.failed, then: line('calm', 'HOLD', 'First: did the money leave your account?', 'If it left, enter its reference on the deal — a pending payment usually lands. If it didn’t, try again or switch the way you pay: IMPS and NEFT work when UPI doesn’t.') },
          { id: 'time', say: 'I can’t pay in time', hear: HEAR.noTime, then: line('calm', 'OK', 'Then don’t pay at all.', 'When the time runs out the deal closes, the seller’s USDT goes back to them, and nothing is taken from you. Never pay after it closes.') },
          { id: 'how', say: 'How do I pay?', hear: /\b(?:how|where|kaise|kahan) (?:do |can |to |should )?(?:i )?(?:pay|send|bhej\w*)\b/, quiet: true, then: { ...line('calm', 'PAY', 'The seller’s own account is on the deal.', `Pay exactly ${inr} in one payment from your own account — by its UPI code or its account number — then enter the bank reference there.`), moves: [deal] } },
          { id: 'other', say: 'Can I pay from another account?', hear: HEAR.otherAccount, quiet: true, then: { ...line('guard', 'OWN', 'Only from an account in your own name that INRP2P knows.', 'Money from someone else’s account is refused and goes back to its sender. Add another account of yours under Bank & wallets.'), moves: [go('Bank & wallets', '/destinations')] } },
          { id: 'out', say: 'I changed my mind', hear: HEAR.out, quiet: true, then: line('calm', 'OK', 'Then simply don’t pay.', 'The deal closes by itself when your time runs out. Nothing is taken from you.') },
        ],
      };
    case 'CONFIRM': {
      if (d.dispute?.status === 'OPEN') {
        return {
          id: 'deal.dispute.buyer',
          open: {
            ...line('guard', 'ON IT', 'The seller says it hasn’t arrived.', `INRP2P decides this from what the banks show, never from words. Your ${usdt} stays locked for you meanwhile.`, d.dispute.buyerAnswered ? 'Your side is with INRP2P.' : 'Add your side now: the reference, the time, the account you paid from.'),
            moves: d.dispute.buyerAnswered ? [] : [go('Add my side', d.href)],
          },
          options: [
            { id: 'evidence', say: 'What should I send?', hear: HEAR.evidence, then: { ...line('calm', 'DOCS', 'Three things: the bank reference, the time, the account you paid from.', 'A line from your bank statement or its PDF helps most — attach it in the deal’s chat. A screenshot alone decides nothing.'), moves: [go('Open the deal’s chat', `${d.href}#deal-chat`)] } },
            { id: 'decide', say: 'How is it decided?', hear: both(HEAR.lose, /\bhow (?:is|will) (?:it|this) (?:be )?decided\b/), then: line('calm', 'RULE', 'By the banks’ records, by a person at INRP2P.', `If they show your ${inr} reached the seller’s account, the ${usdt} is released to you. If it never reached them, the deal is cancelled and your bank traces the money by its reference.`) },
            { id: 'long', say: 'How long does it take?', hear: HEAR.howLong, then: line('calm', 'ON IT', 'As long as the banks’ records take to show it.', `A person at INRP2P has it. I tell you ${reachOf(scene)} the moment it is decided — you don’t need to keep this open.`) },
          ],
        };
      }
      return {
        id: 'deal.confirm.buyer',
        open: d.receiptLate
          ? line('calm', 'ON IT', 'Slower than it should be.', `INRP2P is already following it up with the seller. Your ${usdt} stays locked for you — nothing is cancelled.`)
          : { ...line('calm', 'ON IT', 'The seller is checking their bank.', `${usdt} is released to you the moment they confirm.${d.rail === 'NEFT' ? ' NEFT can take an hour or two to land.' : ''}`), facts: until('Seller has until') },
        options: [
          {
            id: 'nothing', say: 'I paid — why is nothing happening?', hear: both(HEAR.paid, HEAR.howLong),
            then: d.receiptLate
              ? line('calm', 'ON IT', 'The seller’s time ran out, so INRP2P took it.', 'A person is checking your payment with the seller now. The escrow can’t go back to them while your payment is filed.')
              : line('calm', 'ON IT', due ? `Your payment is filed. The seller has until ${due}.` : 'Your payment is filed.', 'If they don’t confirm, INRP2P steps in by itself — you don’t have to ask. Nothing is cancelled.'),
          },
          { id: 'silent', say: 'The seller isn’t answering', hear: HEAR.silent, then: line('calm', 'LOCK', 'They don’t have to answer you.', 'Their clock runs either way, and after it INRP2P checks the payment itself. The escrow moves only on their confirmation or INRP2P’s decision.') },
          { id: 'ref', say: 'I entered the wrong reference', hear: HEAR.wrongRef, then: { ...line('calm', 'FIX', 'A person corrects it with you.', 'Have the right reference ready — your bank app shows it under this payment.'), moves: person(scene, d, 'I entered the wrong bank reference') } },
          { id: 'amount', say: 'I paid a different amount', hear: HEAR.wrongAmount, then: { ...line('calm', 'FIX', 'A person settles the difference.', 'Say exactly what you sent and when. Don’t send a second payment to make it up.'), moves: person(scene, d, 'I paid a different amount') } },
        ],
      };
    }
    case 'RELEASE':
      return {
        id: 'deal.release.buyer',
        open: line('happy', 'TRON', 'Payment confirmed.', `${usdt} is on its way to your wallet.`),
        options: [
          { id: 'where', say: 'It’s not in my wallet yet', hear: both(HEAR.whereUsdt, HEAR.howLong), then: { ...line('calm', 'TRON', 'It is being sent now.', 'The transfer shows on the deal as soon as it is on TRON. Still not there after that? Bring a person in.'), moves: [deal] } },
        ],
      };
    case 'DONE':
      return {
        id: 'deal.done.buyer',
        open: { ...line('happy', 'DONE', 'All settled.', `${usdt} went to your wallet.${d.receipt ? ' Your receipt is ready.' : ''}`), moves: doneMoves(d) },
        options: [
          { id: 'where', say: 'I don’t see the USDT', hear: HEAR.whereUsdt, then: { ...line('calm', 'TRON', 'It left the escrow for your registered wallet.', 'The deal shows the transfer with its hash — any TRON explorer shows it too. Some wallets need a refresh, or the TRC20 USDT token added.'), moves: [deal] } },
        ],
      };
    default: {
      // CANCELLED (a buyer never sees REFUND).
      if (d.closed === 'DECIDED_UNPAID') {
        return {
          id: 'deal.unpaid.buyer',
          open: line('guard', 'OVER', 'INRP2P found your payment didn’t reach the seller.', 'Don’t pay again for this deal. If money left your account, your bank traces it by its reference.'),
          options: [
            { id: 'left', say: 'But money left my account', hear: both(HEAR.paid, /\b(?:left|debited|deducted|cut|kat gaya)\b/), then: { ...line('alert', 'HELP', 'Then a person looks at it with you.', 'Have your bank statement line ready: the reference, the amount and the time.'), moves: person(scene, d, 'The deal was closed as unpaid, but money left my account') } },
          ],
        };
      }
      return {
        id: 'deal.closed.buyer',
        open: line('guard', 'OVER', 'This deal is closed. Don’t pay for it.', d.closed === 'NO_ESCROW' ? 'The seller never locked the USDT. Nothing was taken from you.' : 'Nothing was taken from you.'),
        options: [
          { id: 'paid', say: 'I paid, and it got cancelled', hear: HEAR.paid, then: { ...line('alert', 'HELP', 'Don’t pay again. A person takes it from here.', 'Bring one in now and attach your bank’s record in the deal’s chat: the reference, the amount, the time.'), moves: person(scene, d, 'I paid, and the deal was cancelled') } },
          { id: 'why', say: 'Why was it cancelled?', hear: HEAR.why, then: line('calm', 'OVER', d.closed === 'NO_ESCROW' ? 'The seller didn’t lock the USDT in time.' : d.closed === 'NOT_PAID_IN_TIME' ? 'The time to pay ran out before a payment was filed.' : 'Its time ran out.', 'A price is firm only for its window. Nothing of yours was held.') },
          ...(d.as === 'CLIENT' ? [{ id: 'again', say: 'Get me the same again', hear: HEAR.again, then: { ...line('calm', 'GO', 'One tap.', 'Same amount, at this moment’s price.'), moves: [go('Same again', `/exchange?direction=buy&amount=${plain(d.usdt)}`)] } }] : []),
        ],
      };
    }
  }
}

// A deal: the seller --------------------------------------------------------------------------------------------------

function sellerScript(scene: Scene, d: DealFacts): Script {
  const usdt = usdtWords(d.usdt);
  const inr = inrWords(d.inr);
  const due = d.dueBy ? clock(d.dueBy) : null;
  const until = (label: string): BeatFact[] => (d.dueBy ? [{ label, value: clock(d.dueBy), until: d.dueBy }] : []);
  const deal = go('Open the deal', d.href);
  const exact = d.deposit.exact ? usdtWords(d.deposit.exact) : usdt;

  switch (d.step) {
    case 'ESCROW': {
      const seen = d.deposit.state !== 'NONE' && d.deposit.amount !== null;
      return {
        id: 'deal.escrow.seller',
        open: seen
          ? line('happy', 'TRON', `Got it — ${usdtWords(d.deposit.amount!)} seen on TRON.`, 'Confirming now. The buyer is told to pay as soon as it is final.')
          : { ...line('calm', 'SEND', `Send exactly ${exact} to the deal’s address.`, 'USDT on TRON (TRC20) only. I watch the chain — it counts the moment it lands, with no button to press.'), facts: until('Send by'), moves: [deal] },
        options: [
          {
            id: 'sent', say: 'I sent it — it’s not showing', hear: both(HEAR.sentUsdt, HEAR.notShowing),
            then: seen
              ? line('happy', 'TRON', 'It is here — I see it.', 'TRON is confirming it now. Nothing more to do.')
              : line('calm', 'SCAN', 'Nothing has reached this address yet.', 'From an exchange, a withdrawal can wait in their queue before it is on TRON. Check three things: the network is TRC20, the address is this deal’s, the amount is exact.'),
          },
          { id: 'network', say: 'I used the wrong network', hear: HEAR.network, then: { ...line('alert', 'STOP', 'Don’t send again. A person takes this.', 'Have the transaction hash ready — it shows where the USDT went.'), moves: person(scene, d, 'I sent the USDT on the wrong network') } },
          { id: 'amount', say: 'I sent a different amount', hear: HEAR.wrongAmount, then: { ...line('calm', 'FIX', 'A person sorts the difference.', 'USDT that reaches the deal’s address is never kept: it is matched to the deal or sent back to the wallet it came from.'), moves: person(scene, d, 'I sent a different amount of USDT') } },
          { id: 'time', say: 'I need more time', hear: HEAR.noTime, then: line('calm', 'TIME', due ? `The price is held until ${due}.` : 'The price is held for its window.', 'If the USDT isn’t on TRON by then, the deal closes and nothing leaves your wallet for it. USDT that lands late goes back to the wallet it came from.') },
          { id: 'out', say: 'I changed my mind', hear: HEAR.out, quiet: true, then: line('calm', 'OK', 'Then don’t send.', 'The deal closes by itself when its time runs out. Nothing leaves your wallet.') },
        ],
      };
    }
    case 'PAY':
      return {
        id: 'deal.pay.seller',
        open: d.payFinal
          ? { ...line('calm', 'LAST', 'The buyer’s time is almost up.', `No payment filed, and your ${usdt} comes back to your wallet.`), facts: until('Closes at') }
          : { ...line('guard', 'LOCK', `Your ${usdt} is locked while the buyer pays.`, `Release nothing until ${inr} is in your bank — in your bank app, not in a screenshot.`), facts: until('Buyer has until') },
        options: [
          { id: 'slow', say: 'The buyer isn’t paying', hear: both(HEAR.silent, /\b(?:not|isn'?t|nahi) (?:paying|paid|pay)\b/), then: line('calm', 'LOCK', due ? `They have until ${due}.` : 'Their clock is running.', `If no payment is filed by then, your ${usdt} goes back to the wallet you sent it from — by itself.`) },
          { id: 'first', say: 'They ask me to release first', hear: HEAR.releaseFirst, then: line('guard', 'NO!', 'Never. That is the scam.', 'The escrow releases only on your word, after the rupees are in your bank. If they keep pushing, bring a person in.') },
          { id: 'shot', say: 'They sent a screenshot', hear: HEAR.screenshot, then: line('guard', 'BANK', 'A screenshot is not money.', 'Open your bank app and find the credit yourself, from the buyer’s own name. Until it is there, nothing arrived.') },
          { id: 'early', say: 'The money already arrived', hear: HEAR.early, then: line('calm', 'WAIT', 'Good — now wait for the buyer to file it.', 'Once they enter their reference, the deal asks you to confirm. Check then that the sender’s name is the buyer’s.') },
        ],
      };
    case 'CONFIRM': {
      if (d.dispute?.status === 'OPEN') {
        return {
          id: 'deal.dispute.seller',
          open: { ...line('calm', 'ON IT', 'INRP2P is checking with the banks.', `Your ${usdt} stays locked meanwhile. If the rupees do land, confirm on the deal — that settles it at once.`), moves: [deal] },
          options: [
            { id: 'evidence', say: 'What should I send?', hear: HEAR.evidence, then: { ...line('calm', 'DOCS', 'Your bank statement for this account, around the time of the payment.', 'It shows there is no credit for the buyer’s reference. Attach it in the deal’s chat — a screenshot of the app is weaker than the statement.'), moves: [go('Open the deal’s chat', `${d.href}#deal-chat`)] } },
            { id: 'decide', say: 'How is it decided?', hear: both(HEAR.lose, /\bhow (?:is|will) (?:it|this) (?:be )?decided\b/), then: line('calm', 'RULE', 'By the banks’ records, by a person at INRP2P.', `If your bank shows the ${inr} arrived, the escrow is released to the buyer. If it never arrived, your ${usdt} comes back to you.`) },
            { id: 'long', say: 'How long does it take?', hear: HEAR.howLong, then: line('calm', 'ON IT', 'As long as the banks’ records take to show it.', `A person at INRP2P has it. I tell you ${reachOf(scene)} the moment it is decided.`) },
          ],
        };
      }
      return {
        id: 'deal.confirm.seller',
        open: d.receiptLate
          ? { ...line('guard', 'YOU', 'Your time to confirm has passed.', 'INRP2P is checking. You can still confirm, or say it hasn’t arrived — do it now.'), moves: [deal] }
          : { ...line('guard', 'YOU', 'Check your bank app, not a screenshot.', `Find ${inr} from the buyer’s own account. It’s there — confirm on the deal. It isn’t — say so, and INRP2P checks.`), facts: until('Confirm by'), moves: [deal] },
        options: [
          { id: 'missing', say: 'It hasn’t arrived', hear: HEAR.notArrived, then: { ...line('guard', 'LOCK', d.rail === 'NEFT' ? 'NEFT can take an hour or two — it may still be on its way.' : 'Then say so on the deal: “It hasn’t arrived”.', `${d.rail === 'NEFT' ? 'You have your full time to wait. Still nothing — say so on the deal. ' : ''}That stops the clock and puts INRP2P on it. Your ${usdt} stays locked; nobody gets it by waiting.`), moves: [go('Say it on the deal', d.href)] } },
          { id: 'name', say: 'It came from a different name', hear: HEAR.nameDiffers, then: { ...line('guard', 'STOP', 'Don’t treat it as paid.', 'Rupees from someone else’s account don’t count, and their bank can pull them back. On the deal, enter the name your bank shows — INRP2P checks it, and the escrow stays locked.'), moves: [deal] } },
          { id: 'amount', say: 'The amount is different', hear: HEAR.wrongAmount, then: { ...line('guard', 'STOP', 'Don’t confirm a wrong amount.', 'On the deal, tap “It hasn’t arrived” and choose “A different amount”. INRP2P settles the difference with both of you.'), moves: [deal] } },
          { id: 'sure', say: 'How do I know it’s really there?', hear: both(HEAR.sure, HEAR.screenshot), then: line('guard', 'BANK', 'Only your bank app or statement counts.', 'Not an SMS, not a screenshot, not the buyer’s word. Confirming releases the USDT, and that cannot be undone.') },
          { id: 'mistake', say: 'I confirmed by mistake', hear: HEAR.mistake, quiet: true, then: { ...line('alert', 'HELP', 'A person, right now.', 'A release cannot be undone on TRON, but INRP2P can still act with the buyer. Say exactly what happened.'), moves: person(scene, d, 'I confirmed the payment by mistake') } },
        ],
      };
    }
    case 'RELEASE':
      return { id: 'deal.release.seller', open: line('happy', 'DONE', 'Done on your side.', 'The escrow is releasing to the buyer. Nothing more to do.'), options: [
        { id: 'mistake', say: 'I confirmed by mistake', hear: HEAR.mistake, quiet: true, then: { ...line('alert', 'HELP', 'A person, right now.', 'A release cannot be undone on TRON, but INRP2P can still act with the buyer. Say exactly what happened.'), moves: person(scene, d, 'I confirmed the payment by mistake') } },
      ] };
    case 'DONE':
      return {
        id: 'deal.done.seller',
        open: { ...line('happy', 'DONE', 'All settled.', `${inr} for ${usdt}.${d.receipt ? ' Your receipt is ready.' : ''}`), moves: doneMoves(d) },
        options: [
          { id: 'recall', say: 'My bank took the money back', hear: /\b(?:took|taken|pulled|recalled?|revers\w+|chargeback|freez\w+|frozen|lien|hold on (?:my )?account)\b/, then: { ...line('alert', 'HELP', 'A person takes this with you.', 'Have your bank’s message or statement line ready. INRP2P has the full record of this deal: who paid, from which account, and when.'), moves: person(scene, d, 'My bank reversed or froze the payment of this deal') } },
        ],
      };
    case 'REFUND':
      return {
        id: 'deal.refund.seller',
        open: line('calm', 'BACK', `Your ${usdtWords(d.back?.amount ?? d.usdt)} is coming back.`, backWords(d)),
        options: [
          { id: 'where', say: 'It’s not back yet', hear: both(HEAR.whereUsdt, HEAR.howLong), then: line('calm', 'BACK', backWords(d), 'It returns to the wallet you sent it from — nowhere else. Nothing of yours is kept.') },
          { id: 'why', say: 'Why did the deal stop?', hear: HEAR.why, then: line('calm', 'BACK', d.closed === 'DECIDED_UNPAID' ? 'INRP2P found the buyer’s payment did not arrive.' : 'The buyer didn’t pay in time.', 'So the deal is undone and your USDT comes back whole.') },
        ],
      };
    default:
      return {
        id: 'deal.closed.seller',
        open: d.back
          ? line('calm', 'BACK', d.back.status === 'SENT' ? 'Deal closed. Your USDT is back.' : 'Deal closed. Your USDT is coming back.', backWords(d))
          : line('calm', 'OVER', 'Deal closed.', d.as === 'CLIENT' ? 'Nothing left your wallet for it.' : 'Nothing of yours is held.'),
        options: [
          { id: 'late', say: 'I sent the USDT after it closed', hear: HEAR.sentUsdt, then: { ...line('calm', 'BACK', 'It goes back to the wallet it came from.', 'USDT that lands on a closed deal is never kept. A person confirms it with you.'), moves: person(scene, d, 'I sent USDT after the deal closed') } },
          { id: 'why', say: 'Why was it cancelled?', hear: HEAR.why, then: line('calm', 'OVER', d.closed === 'NO_ESCROW' ? 'The USDT didn’t reach the escrow in time.' : d.closed === 'DECIDED_UNPAID' ? 'INRP2P found the buyer’s payment did not arrive.' : d.closed === 'NOT_PAID_IN_TIME' ? 'The buyer didn’t pay in time.' : 'Its time ran out.', 'A price is firm only for its window.') },
          ...(d.as === 'CLIENT' ? [{ id: 'again', say: 'Get me the same again', hear: HEAR.again, then: { ...line('calm', 'GO', 'One tap.', 'Same amount, at this moment’s price.'), moves: [go('Same again', `/exchange?direction=sell&amount=${plain(d.usdt)}`)] } }] : []),
        ],
      };
  }
}

const plain = (amount: string) => (amount.includes('.') ? amount.replace(/0+$/, '').replace(/\.$/, '') : amount);

function backWords(d: DealFacts): string {
  if (!d.back) return 'Nothing of yours is held.';
  return d.back.status === 'SENT' ? 'It is back in the wallet you sent it from.' : d.back.status === 'SENDING' ? 'It is on TRON now, on its way to the wallet you sent it from.' : 'It is queued to return to the wallet you sent it from.';
}

function doneMoves(d: DealFacts): Move[] {
  const out: Move[] = [];
  if (d.as === 'CLIENT') {
    if (d.receipt) out.push(go('Receipt', `/api/receipts/${encodeURIComponent(d.ref)}`));
    out.push(go('Same again', `/exchange?direction=${d.role === 'SELLER' ? 'sell' : 'buy'}&amount=${plain(d.usdt)}`));
  }
  return out;
}

function holdScript(scene: Scene, d: DealFacts): Script {
  return {
    id: 'deal.hold',
    open: line('calm', 'HOLD', 'Paused for a check by INRP2P.', 'Nothing is lost, and no clock runs against you. I show you the moment it moves.'),
    options: [
      { id: 'why', say: 'Why is it paused?', hear: HEAR.why, then: line('calm', 'HOLD', 'Something on this deal needs a person’s eyes.', 'Usually an amount or a name that didn’t match by itself. They need nothing from you unless they ask in the deal’s chat.') },
      { id: 'long', say: 'How long will it take?', hear: HEAR.howLong, then: line('calm', 'HOLD', 'A person at INRP2P is on it.', `I tell you ${reachOf(scene)} the moment it moves. ${d.role === 'SELLER' ? 'Your USDT' : 'The USDT'} stays locked in escrow meanwhile.`) },
    ],
  };
}

function dealScript(scene: Scene, d: DealFacts): Script {
  const live = d.step !== 'DONE' && d.step !== 'CANCELLED';
  if (d.hold && live && d.dispute?.status !== 'OPEN') return holdScript(scene, d);
  return d.role === 'BUYER' ? buyerScript(scene, d) : sellerScript(scene, d);
}

// The Exchange --------------------------------------------------------------------------------------------------------

function marketLine(scene: Scene): string | null {
  const { SELL_USDT: sell, BUY_USDT: buy } = scene.world.market;
  return sell !== null && buy !== null ? `Market now: sell at ${rateWords(sell)}, buy at ${rateWords(buy)} per USDT.` : null;
}

const consentOption = (scene: Scene): Option => ({
  id: 'less', say: 'Change what you send me', hear: HEAR.less,
  then: {
    ...line('calm', 'ZZZ?', 'Your call.', scene.facts?.preference.outreach === 'NONE' ? 'Right now I send you nothing outside the app.' : scene.facts?.preference.outreach === 'ALL' ? 'Right now I tell you everything — also when someone wants what you have.' : 'Right now I write only about what you started: your requests, your setup, your deals.', 'At most once a day, never at night.'),
    moves: [
      act('Only what I started', { type: 'CONSENT', outreach: 'SERVICE' }),
      act('Everything', { type: 'CONSENT', outreach: 'ALL' }),
      act('Nothing outside the app', { type: 'CONSENT', outreach: 'NONE' }),
    ],
  },
});

function priceScript(scene: Scene): Script {
  const m = scene.facts!.member!;
  const q = m.liveQuote!;
  const sell = m.lastRequest?.direction === 'SELL_USDT';
  const market = marketLine(scene);
  return {
    id: 'ask.price',
    open: { ...line('happy', '₹ OK', q.held ? 'I found you a price.' : 'Your price is ready.', 'One price for the whole amount. Nothing is committed until you accept.'), facts: [{ label: 'Held until', value: istTime(q.expiresAt), until: q.expiresAt.toISOString() }], moves: [go('See the price', '/exchange')] },
    options: [
      { id: 'after', say: 'What happens after I accept?', hear: HEAR.after, then: line('calm', 'NEXT', sell ? 'You send the USDT to the deal’s own escrow address.' : 'The seller locks the USDT in escrow first.', sell ? 'Then the buyer pays rupees straight into your bank, you confirm they arrived, and the escrow is released.' : 'Then you pay from your own account and enter the bank reference; the USDT is released to your wallet when the seller confirms.') },
      { id: 'good', say: 'Is it a good price?', hear: HEAR.good, then: line('calm', 'FIRM', market ?? 'It is a firm price for your whole amount.', 'The market’s rate is for small sizes and moves; yours is firm for all of it until its time runs out.') },
      { id: 'fees', say: 'Any fees?', then: general(scene, 'FEES', 'FEES') },
    ],
  };
}

function searchScript(scene: Scene): Script {
  const f = scene.facts!;
  const r = f.member!.lastRequest!;
  const amount = amountWords(r.amount, r.currency);
  const reach = reachOf(scene);
  const online = scene.ask?.tradersOnline ?? null;
  const ready = scene.ask?.readyNowUsdt ?? null;
  const until = r.waitingUntil ? istWhen(r.waitingUntil, scene.now) : null;
  const direction = r.direction === 'SELL_USDT' ? 'sell' : 'buy';
  if (!r.waitingUntil) {
    return {
      id: 'ask.pricing',
      open: { ...line('calm', '₹ ?', `Getting a price for ${amount}.`, `It lands on the Exchange by itself, and I tell you ${reach}.`), moves: [go('See your request', '/exchange')] },
      options: [
        { id: 'long', say: 'How long does it take?', hear: HEAR.howLong, then: line('calm', '₹ ?', 'Usually seconds when a trader is online.', 'If nobody can price it right away, I keep looking for you and hold the price when I find one.') },
        { id: 'stop', say: 'Stop — I changed my mind', hear: both(HEAR.stop, HEAR.out), then: { ...line('calm', 'STOP', `Stop the request for ${amount}?`, 'Nothing is committed. You can ask again at any time, at that moment’s price.'), moves: [act('Stop looking', { type: 'STOP_LOOKING', request: r.ref })] } },
      ],
    };
  }
  const why: Line = online === 0
    ? line('calm', 'SCAN', 'Nobody with that side is online right now.', `I keep your request in front of every trader who comes online${until ? ` until ${until}` : ''}.`)
    : ready !== null
      ? { ...line('calm', 'SCAN', `Traders online can take about ${ready} USDT right now.`, 'That is less than you asked. Take that much now, or I keep looking for all of it.'), moves: [go(`Get a price for ${ready} USDT`, `/exchange?direction=${direction}&amount=${ready.replace(/,/g, '')}`)] }
      : line('calm', 'SCAN', online === null ? 'No trader has priced this size yet.' : `${online === 1 ? 'One trader is' : `${online} traders are`} online, but none has priced this size yet.`, 'They are told a client is waiting. The moment one prices it, the price is yours for 10 minutes.');
  return {
    id: 'ask.waiting',
    open: {
      ...line('calm', 'SCAN', `I’m finding a trader for ${amount}.`, `${online === null ? '' : online === 0 ? 'Nobody with that side is online right now. ' : `${online === 1 ? 'One trader' : `${online} traders`} with that side ${online === 1 ? 'is' : 'are'} online. `}The moment one prices it, I hold the price 10 minutes and tell you ${reach}.`),
      facts: r.waitingUntil ? [{ label: 'Looking until', value: until! }] : [],
    },
    options: [
      { id: 'why', say: 'Why is there no price yet?', hear: HEAR.why, then: why },
      { id: 'long', say: 'How long will you look?', hear: HEAR.howLong, then: line('calm', 'SCAN', until ? `Until ${until}.` : 'For as long as the request is open.', 'Then I stop and tell you. You don’t need to keep this page open.') },
      ...(f.telegramLinked || scene.channel === 'TELEGRAM' ? [] : [{ id: 'ping', say: 'Tell me on Telegram', hear: HEAR.telegram, then: { ...line('calm', 'PING', 'Connect Telegram, and I ping you the second it’s priced.', 'A held price lasts 10 minutes — that is how you don’t miss it.'), moves: [go('Connect Telegram', '/account')] } }]),
      { id: 'stop', say: 'Stop looking', hear: both(HEAR.stop, HEAR.out), then: { ...line('calm', 'STOP', `Stop looking for ${amount}?`, 'You can ask again at any time, at that moment’s price.'), moves: [act('Stop looking', { type: 'STOP_LOOKING', request: r.ref })] } },
    ],
  };
}

const WHY_STEP: Record<string, readonly [string, string]> = {
  open_account: ['An account is where your deals and their receipts live.', 'It takes a minute: a name, and you are in. No documents to upload.'],
  add_destination: ['Buyers pay rupees straight into your bank; USDT you buy lands in your wallet.', 'I need one of the two to get you a firm price — a bank to sell, a TRC20 wallet to buy.'],
  first_request: ['A price costs nothing and commits nothing.', 'You tell me an amount, I get one firm price for all of it, and you decide.'],
  apply_trader: ['Traders price deals for clients and keep their margin over the market.', 'Applying takes a bank account in your own name, your wallet and the sides you trade.'],
  send_reserve: ['The Security Reserve stands behind your orders, so a client’s deal is safe with you.', 'It stays yours: it comes back when you leave the programme with nothing open.'],
  set_prices: ['Without a price no order can reach you.', 'Set one per side — fixed, or following the market by your margin.'],
  fix_bank_name: ['Rupees only move between accounts in the two people’s own names.', 'The account on your application is in another name, so it can’t take a client’s payment.'],
  supply_back: ['Last time nobody could take your amount.', 'A trader who takes that much is online now — ask again and the price is firm.'],
  come_back: ['Nothing to do — only if you want to trade.', 'Your last terms are one tap away.'],
};

function stepScript(scene: Scene): Script {
  const b = scene.brief!;
  const why = b.playbook ? WHY_STEP[b.playbook] : undefined;
  return {
    id: `step.${b.playbook ?? 'wait'}`,
    open: { ...line(b.mood === 'alert' ? 'guard' : 'calm', b.kind === 'STEP' ? 'NEXT' : b.kind === 'MOVE' ? 'YOU' : 'DEAL', `${b.title}.`, b.body), moves: b.action ? [go(b.action.label, b.action.href)] : [] },
    options: [
      ...(why ? [{ id: 'why', say: 'Why do I need this?', hear: HEAR.why, then: line('calm', 'WHY', why[0], why[1]) }] : []),
      { id: 'safe', say: 'Is it safe?', then: general(scene, 'SAFETY', 'SAFE') },
      ...(b.playbook ? [{ id: 'later', say: 'Not now', hear: HEAR.notNow, then: { ...line('calm', 'ZZZ', 'No hurry.', 'I’ll leave it for a week.'), moves: [act('Remind me in a week', { type: 'SNOOZE', playbook: b.playbook })] } }] : []),
      consentOption(scene),
    ],
  };
}

function restScript(scene: Scene): Script {
  const f = scene.facts!;
  const m = f.member;
  const last = m?.lastTrade ?? null;
  const market = marketLine(scene);
  const again = last ? go('Same again', `/exchange?direction=${last.direction === 'SELL_USDT' ? 'sell' : 'buy'}&amount=${plain(last.base)}`) : null;
  const open: Line = last
    ? { ...line('calm', 'HI!', `Last time you ${last.direction === 'SELL_USDT' ? 'sold' : 'bought'} ${usdtWords(last.base)} at ${rateWords(last.rateMicro)}.`, market ?? 'Nothing needs you right now — I’m keeping watch.'), moves: again ? [again] : [] }
    : { ...line('calm', 'HI!', scene.brief ? `${scene.brief.title}.` : 'All quiet.', market ?? 'Nothing needs you right now — I’m keeping watch.'), moves: m?.exchangeAccess ? [go('Ask for a price', '/exchange')] : [] };
  return {
    id: 'rest',
    open,
    options: [
      // Someone who has traded here knows how; a newcomer asks.
      ...(last ? [] : [{ id: 'sell', say: 'How do I sell USDT?', then: general(scene, 'HOW_SELL', 'SELL') }, { id: 'buy', say: 'How do I buy USDT?', then: general(scene, 'HOW_BUY', 'BUY') }]),
      { id: 'safe', say: 'Is it safe?', then: { ...general(scene, 'SAFETY', 'SAFE'), tone: 'guard' } },
      { id: 'fees', say: 'What does it cost?', then: general(scene, 'FEES', 'FEES') },
      consentOption(scene),
    ],
  };
}

function strangerScript(): Script {
  return {
    id: 'stranger',
    open: line('happy', 'HI!', 'Hey! I’m Bhai — INRP2P’s robot.', 'Connect your Telegram in your INRP2P workspace and I’ll tell you about your own deals right here. Meanwhile, ask me anything about how it works.'),
    options: [],
  };
}

/** The script for the scene: the deal in front of the person, then their request, their step, or the quiet market. */
export function scriptOf(scene: Scene): Script {
  if (!scene.facts) return strangerScript();
  if (scene.deal) return dealScript(scene, scene.deal);
  const b = scene.brief;
  const m = scene.facts.member;
  if (m?.liveQuote) return priceScript(scene);
  if (b?.kind === 'SEARCH' && m?.lastRequest) return searchScript(scene);
  if (b && (b.kind === 'STEP' || b.kind === 'MOVE' || b.kind === 'DEAL')) return stepScript(scene);
  return restScript(scene);
}

// Beats ---------------------------------------------------------------------------------------------------------------

const shown = (script: Script, without: string | null): Reply[] =>
  script.options.filter((o) => !o.quiet && o.id !== without).slice(0, REPLIES_SHOWN).map((o) => ({ id: o.id, say: o.say }));

/** What the conversation is about, in a few words over his line: the deal, the request — or nothing. */
function aboutOf(scene: Scene): string | null {
  const d = scene.deal;
  if (d) return `${d.role === 'BUYER' ? 'Buying' : 'Selling'} ${usdtWords(d.usdt)} · ${d.ref}`;
  const r = scene.facts?.member?.lastRequest;
  if (r && (scene.facts!.member!.liveQuote || scene.brief?.kind === 'SEARCH')) return `${r.direction === 'SELL_USDT' ? 'Selling' : 'Buying'} ${amountWords(r.amount, r.currency)} · ${r.ref}`;
  return null;
}

/** The desk's answer to the person's last question: said once, where the conversation opens — never mid-exchange. */
function answeredOf(scene: Scene): Beat['answered'] {
  const q = scene.question;
  return q?.status === 'ANSWERED' && q.answer ? { ref: q.ref, question: q.question ?? '', answer: q.answer } : null;
}

function beat(scene: Scene, script: Script, id: string, l: Line, said: string | null, without: string | null): Beat {
  return { id, about: aboutOf(scene), tone: l.tone, visor: l.visor, lines: l.lines, facts: l.facts ?? [], replies: shown(script, without), moves: l.moves ?? [], person: doorOf(scene, said), answered: id === script.id ? answeredOf(scene) : null, now: scene.now.toISOString() };
}

/** What Bhai says first, looking at the scene. */
export function openBeat(scene: Scene): Beat {
  const script = scriptOf(scene);
  return beat(scene, script, script.id, script.open, null, null);
}

/** What he says to a line the person picked. Null when the scene has no such line any more — it has moved on. */
export function replyBeat(scene: Scene, replyId: string): { readonly beat: Beat; readonly said: string } | null {
  const script = scriptOf(scene);
  const o = script.options.find((x) => x.id === replyId);
  if (!o) return null;
  return { beat: beat(scene, script, `${script.id}>${o.id}`, o.then, o.say, o.id), said: o.say };
}

/** Which of the scene's lines a typed sentence means, if any — the script's own order decides between two. */
export function hearIn(scene: Scene, text: string): string | null {
  const t = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  for (const o of scriptOf(scene).options) if (o.hear?.test(t)) return o.id;
  return null;
}

/** A beat that is not part of a script: a general answer, a refusal, a hand-off. The scene's own lines follow it. */
export function plainBeat(scene: Scene, id: string, tone: BeatTone, visor: string, lines: readonly string[], moves: readonly Move[] = [], said: string | null = null): Beat {
  return beat(scene, scriptOf(scene), id, { tone, visor, lines, moves }, said, null);
}

/** Whether a typed sentence is about what Bhai may send: heard in every situation, because it is the person's to say anywhere. */
export const hearsConsent = (text: string): boolean => HEAR.less.test(text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim());

/** What he may send, as the person's own switch — the same three moves wherever it is asked. */
export function consentBeat(scene: Scene, said: string | null = null): Beat {
  const l = consentOption(scene).then;
  return plainBeat(scene, 'consent', l.tone, l.visor, l.lines, l.moves ?? [], said);
}

/** A beat's name as the record keeps it: capitals and underscores, 30 at most (`robot_exchange.intent`). */
export function beatLabel(id: string): string {
  const s = id.toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_+|_+$/g, '');
  return (s.length >= 2 ? s : 'OTHER').slice(0, 30).replace(/_+$/, '');
}

/** A beat in plain words, for a channel with no buttons: his lines, then the figures, as sentences. */
export function beatText(b: Beat): string {
  const facts = b.facts.map((f) => `${f.label} ${f.value}.`).join(' ');
  return [...b.lines, facts].filter(Boolean).join(' ');
}
