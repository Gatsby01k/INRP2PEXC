import type { Lang } from '../../i18n/lang.ts';
import type { Says, Sides } from './exchange.ts';

/**
 * What a deal's slip says in every state it can be in (DECISIONS D-47): the same words for the client whose request the
 * deal came from, for the one who met it (ADR 0033) and for the trader who fills it. `{other}` is the other side: `buyer` for a seller, and the reverse.
 *
 * A name is printed only where the person already has it: the buyer sees whom it pays; the seller is never told who
 * pays, because writing down what their bank shows is the check (ADR 0030).
 */
export interface DealWords {
  /** The page's heading, for whoever does not see the slip. */
  readonly page: Sides;
  readonly other: Sides;
  readonly now: string;
  readonly then: string;
  readonly by: string;
  readonly at: string;
  readonly copy: string;
  readonly copied: string;
  readonly cannot: string;
  /** Seller: the USDT goes to the deal's own address. */
  readonly send: {
    readonly title: string;
    readonly open: string;
    readonly over: string;
    readonly to: string;
    readonly address: string;
    readonly qr: string;
    readonly copyAddress: string;
    readonly copyAmount: string;
    readonly fee: string;
    readonly net: string;
    readonly netNote: string;
    readonly from: string;
    readonly fromNote: string;
    /** For one with a wallet on file to sell from: from any other, the deal waits for a check. */
    readonly only: string;
    readonly onlyNote: string;
    readonly after: string;
    readonly afterNote: string;
    readonly late: string;
    readonly lateNote: string;
    readonly show: string;
    readonly showNote: string;
    /** A part of it came: the rest goes to the same address. */
    readonly rest: string;
    readonly part: string;
    readonly partNote: string;
  };
  /** Seller: USDT at the deal's address that is not counted to it, before the escrow is full and after. */
  readonly apart: { readonly before: string; readonly beforeNote: string; readonly after: string; readonly afterNote: string };
  readonly seen: {
    readonly title: string;
    readonly to: string;
    readonly landed: string;
    readonly look: string;
    readonly confirming: string;
    readonly confirmingNote: string;
    readonly next: string;
  };
  /** Seller: the buyer is paying. */
  readonly pays: {
    readonly title: string;
    readonly open: string;
    readonly final: string;
    readonly to: string;
    readonly locked: string;
    readonly lockedNote: string;
    readonly paying: string;
    readonly payingBy: string;
    readonly payingOwn: string;
    readonly lands: string;
    readonly look: string;
    readonly wait: string;
    readonly waitNote: string;
    readonly finalNote: string;
    /** A payment was named and did not count: a person sorts it out, and no clock runs. */
    readonly missed: string;
    readonly missedNote: string;
  };
  /** Seller: the buyer says they paid. */
  readonly check: {
    readonly title: string;
    readonly from: string;
    readonly fromLabel: string;
    readonly fromHint: string;
    readonly utr: string;
    readonly paid: string;
    readonly paidAny: string;
    readonly answer: string;
    readonly picture: string;
    readonly late: string;
    readonly look: string;
    readonly rule: string;
    readonly tear: string;
    readonly tearNote: string;
    readonly locked: string;
    readonly not: string;
    readonly other: string;
    readonly sure: string;
    readonly close: string;
    readonly wrong: string;
  };
  /** Seller: what their bank shows instead. */
  readonly not: {
    readonly title: string;
    readonly reasons: { readonly NO_CREDIT: string; readonly WRONG_AMOUNT: string; readonly OTHER: string };
    readonly note: string;
    readonly example: { readonly NO_CREDIT: string; readonly WRONG_AMOUNT: string; readonly OTHER: string };
    readonly line: string;
    readonly go: string;
    readonly keep: string;
  };
  readonly review: {
    readonly title: Sides;
    readonly sub: Sides;
    readonly said: { readonly NO_CREDIT: string; readonly WRONG_AMOUNT: string; readonly OTHER: string };
    readonly theySaid: { readonly NO_CREDIT: string; readonly WRONG_AMOUNT: string; readonly OTHER: string };
    readonly answered: string;
    readonly waiting: string;
    readonly checking: string;
    readonly decides: string;
    readonly rest: string;
    readonly restNote: string;
    readonly after: string;
    readonly yours: string;
    readonly label: string;
    readonly example: string;
    readonly private: string;
    readonly go: string;
    readonly sent: string;
    readonly change: string;
    readonly keep: string;
  };
  readonly done: {
    readonly title: string;
    readonly quick: string;
    readonly plain: string;
    readonly to: Sides;
    readonly locked: string;
    readonly paid: Sides;
    readonly tore: Sides;
    readonly going: string;
    readonly each: string;
    readonly share: string;
    readonly text: Sides;
    readonly again: Sides;
    /** Back to the list of a trader's orders, or of a desk's deals. */
    readonly list: { readonly orders: string; readonly deals: string };
    readonly receipt: string;
    readonly receiptSoon: string;
  };
  /** Buyer: the seller's USDT is not locked yet. */
  readonly wait: {
    readonly title: string;
    readonly sub: string;
    readonly price: string;
    readonly priceNote: string;
    readonly sends: string;
    readonly sendsNote: string;
    readonly locks: string;
    readonly you: string;
    readonly dont: string;
    readonly dontNote: string;
  };
  readonly pay: {
    readonly title: string;
    readonly open: string;
    readonly final: string;
    readonly finalNote: string;
    readonly how: string;
    readonly minutes: string;
    readonly hours: string;
    /** The way to pay was changed after the time for changing it: the deadline is as it was. */
    readonly sameTime: string;
    readonly missed: string;
    readonly locked: string;
    readonly name: string;
    readonly upi: string;
    readonly holder: string;
    readonly number: string;
    readonly ifsc: string;
    readonly ifscBad: string;
    readonly remarks: string;
    readonly copyUpi: string;
    readonly copyNumber: string;
    readonly pasteUpi: string;
    readonly pasteNumber: string;
    readonly qr: string;
    readonly different: string;
    readonly dont: string;
    readonly dontNote: string;
    readonly shown: string;
    readonly bankInstead: string;
    readonly back: string;
    readonly large: string;
    readonly paid: string;
    readonly utr: string;
    readonly digits: string;
    readonly letters: string;
    readonly where: string;
    readonly otherRail: string;
    readonly notYet: string;
    readonly from: string;
    readonly addFrom: string;
    readonly addFromKey: string;
    readonly go: string;
    readonly goBank: string;
    readonly say: string;
    readonly sayBank: string;
    readonly photo: string;
    readonly photoRemove: string;
    readonly photoFailed: string;
    readonly preparing: string;
  };
  /** Buyer: paid, and the seller is looking. */
  readonly paid: {
    readonly title: string;
    readonly to: string;
    readonly you: string;
    readonly looks: string;
    readonly tears: string;
    readonly noAnswer: string;
    readonly late: string;
    readonly lateNote: string;
    readonly stays: string;
    readonly staysNote: string;
  };
  readonly coming: {
    readonly title: string;
    readonly to: string;
    readonly saw: string;
    readonly sends: string;
    readonly sendsNote: string;
  };
  readonly back: {
    readonly title: string;
    readonly done: string;
    readonly to: string;
    readonly late: string;
    readonly unpaid: string;
    readonly goes: string;
    readonly went: string;
    readonly rest: string;
    readonly restNote: string;
  };
  readonly closed: {
    readonly title: string;
    readonly notSent: string;
    readonly notSentNote: string;
    readonly notLocked: string;
    readonly notLockedNote: string;
    readonly late: string;
    readonly lateNote: string;
    readonly unpaid: string;
    readonly unpaidNote: string;
    readonly other: string;
    readonly otherNote: string;
  };
  readonly held: {
    readonly title: string;
    readonly note: string;
    readonly noteBody: string;
    readonly notYours: string;
    /** What the deal is for, beside what came. */
    readonly needs: string;
    readonly chat: string;
    /** The buyer, whose account to pay is off the slip while the deal waits. */
    readonly dont: string;
    readonly dontNote: string;
  };
  readonly more: {
    readonly title: string;
    readonly ref: string;
    readonly rate: string;
    readonly fee: string;
    readonly opened: string;
    readonly to: Sides;
    readonly tx: string;
    /** The board over the window, for whoever does not see it. */
    readonly rateBoard: string;
  };
  readonly sms: {
    readonly offer: string;
    readonly offerNote: string;
    readonly wait: string;
    readonly again: string;
    readonly match: string;
    readonly differs: string;
    readonly notThis: string;
    readonly from: string;
    readonly account: string;
    readonly same: string;
    readonly notSame: string;
    readonly care: string;
    readonly unasked: string;
    readonly unaskedNote: string;
  };
  readonly chat: {
    readonly title: Sides;
    readonly write: Sides;
    readonly attach: string;
    readonly remove: string;
    readonly rule: string;
    readonly them: Sides;
    readonly inrp2p: string;
    readonly you: string;
    readonly joined: string;
    readonly called: string;
    readonly youCalled: string;
    readonly theyCalled: Sides;
    readonly receipt: string;
    readonly picture: string;
    readonly closed: string;
    readonly fresh: string;
    readonly file: string;
  };
  /** Bhai's own lines in the chat, in his light (the choice of the owner, from the third variant). */
  readonly bhai: {
    readonly send: Says;
    readonly wait: Says;
    readonly locked: { readonly sell: Says; readonly buy: Says };
    readonly filed: { readonly sell: Says; readonly buy: Says };
    readonly review: Says;
    readonly done: { readonly sell: Says; readonly buy: Says };
    readonly back: Says;
    readonly closed: Says;
    readonly leaves: { readonly them: Says; readonly you: Says };
    readonly cancels: { readonly them: Says; readonly you: Says };
  };
}

const en: DealWords = {
  page: { sell: 'Sell {usdt} USDT', buy: 'Buy {usdt} USDT' },
  other: { sell: 'buyer', buy: 'seller' },
  now: 'now',
  then: 'then',
  by: 'by {time}',
  at: 'at {time}',
  copy: 'Copy',
  copied: 'Copied',
  cannot: 'Someone with the right to trade for this account does this step.',
  send: {
    title: 'Send by {time}',
    open: 'Send {usdt} USDT',
    over: 'The time to send is up',
    to: 'to the address Bhai made for this deal alone',
    address: 'Address, TRON (TRC20)',
    qr: 'The deal’s address as a code',
    copyAddress: 'Copy the address',
    copyAmount: 'Copy the amount',
    fee: 'TRON’s fee is already in it: {fee} USDT',
    net: 'Only on TRON, TRC20',
    netNote: 'sent on another network, it is lost',
    from: 'From your wallet or an exchange',
    fromNote: 'Binance and Bybit work too',
    only: 'From your own wallet {wallet}',
    onlyNote: 'sent from any other, or from an exchange, the deal waits until INRP2P has looked',
    after: 'Nothing to press after that',
    afterNote: 'Bhai sees it land by himself. Then the buyer sends {inr} to your bank.',
    late: 'Don’t send it now',
    lateNote: 'Sent it already? Bhai is still looking for it, and it does not get lost.',
    show: 'Show the address',
    showNote: 'The buyer pays you once your USDT is locked there. If they don’t pay in time, it comes back to you.',
    rest: 'Send the rest',
    part: '{usdt} USDT is here',
    partNote: 'send the rest to the same address',
  },
  apart: {
    before: '{usdt} USDT here is not counted',
    beforeNote: 'It is more than the deal needs, or it came from someone else’s wallet. INRP2P is looking at it. Ask in the chat before you send again.',
    after: 'Another {usdt} USDT came to this address',
    afterNote: 'It is not part of this deal. INRP2P is looking at it, and the deal goes on.',
  },
  seen: {
    title: 'Your USDT is here',
    to: 'at the address Bhai made for this deal alone',
    landed: '{usdt} USDT landed',
    look: 'see it on TRON',
    confirming: 'TRON is confirming it',
    confirmingNote: 'about a minute',
    next: 'the buyer sends {inr} to your bank',
  },
  pays: {
    title: 'Rupees by {time}',
    open: 'Rupees are on the way',
    final: 'The buyer is late',
    to: 'to {to}, for your {usdt} USDT',
    locked: 'Bhai locked your {usdt} USDT',
    lockedNote: 'in an address for this deal alone',
    paying: 'The buyer is paying you',
    payingBy: 'by {rail}, from their own account',
    payingOwn: 'from their own account',
    lands: '{inr} lands in your bank',
    look: 'you look, then tear the slip',
    wait: 'Don’t tear yet',
    waitNote: 'Bhai writes to you the moment the rupees are sent. You can close the app.',
    finalNote: 'If they don’t say they paid by {time}, your {usdt} USDT comes back to you.',
    missed: 'A payment did not count',
    missedNote: 'INRP2P is sorting it out with the buyer',
  },
  check: {
    title: 'Is it in your bank?',
    from: 'From',
    fromLabel: 'Sender’s name, as your bank shows it',
    fromHint: 'name in your bank app',
    utr: 'UTR',
    paid: 'Paid by {rail} at',
    paidAny: 'Paid at',
    answer: 'Answer by',
    picture: 'See theirs',
    late: 'Slower than usual for {rail}. INRP2P is following it up.',
    look: 'Open your bank app and look.',
    rule: 'Is all of it there? Write who sent it and tear the slip. A screenshot is not money.',
    tear: 'Tear to release',
    tearNote: '{usdt} USDT goes to the buyer',
    locked: 'First write who it came from',
    not: 'Not in my bank yet',
    other: 'Release without tearing',
    sure: 'Tap again: {usdt} USDT goes to the buyer',
    close: 'Close to the buyer’s name, but not the same. INRP2P is checking it, and your USDT stays locked.',
    wrong: 'This is not the buyer’s account. Don’t spend this money, it goes back to its sender. Your USDT stays locked.',
  },
  not: {
    title: 'What does your bank show?',
    reasons: { NO_CREDIT: 'Nothing came', WRONG_AMOUNT: 'Another amount', OTHER: 'Something else' },
    note: 'What INRP2P should know',
    example: { NO_CREDIT: 'for example: no credit with this UTR', WRONG_AMOUNT: 'for example: only ₹30,000 came, at 2:09 pm', OTHER: 'say what is wrong' },
    line: 'UPI and IMPS land in seconds, NEFT can take a few hours. Your {usdt} USDT stays locked while INRP2P checks with the banks. The buyer does not see what you write.',
    go: 'Tell INRP2P',
    keep: 'Keep waiting',
  },
  review: {
    title: { sell: 'INRP2P is checking', buy: 'The seller can’t see it' },
    sub: { sell: 'Your {usdt} USDT stays locked until it is settled.', buy: '{usdt} USDT stays locked for you until it is settled.' },
    said: { NO_CREDIT: 'You said nothing came', WRONG_AMOUNT: 'You said another amount came', OTHER: 'You said something is wrong' },
    theySaid: { NO_CREDIT: 'The seller says nothing came', WRONG_AMOUNT: 'The seller says another amount came', OTHER: 'The seller says something is wrong' },
    answered: 'The buyer sent their details',
    waiting: 'Waiting for the buyer’s details',
    checking: 'INRP2P is checking with the banks',
    decides: 'INRP2P decides by what your bank shows',
    rest: 'Nothing to do for now',
    restNote: 'INRP2P may ask you for a bank statement, here in the chat.',
    after: 'It came after all',
    yours: 'Help INRP2P find it',
    label: 'For INRP2P',
    example: 'for example: paid by IMPS from HDFC ••4821 at 2:02 pm',
    private: 'Only INRP2P reads this. Never send the money a second time.',
    go: 'Send to INRP2P',
    sent: 'INRP2P has your details',
    change: 'Change',
    keep: 'Leave it as it was',
  },
  done: {
    title: 'Done in {minutes} minutes',
    quick: 'Done in a minute',
    plain: 'Done',
    to: { sell: 'in {to}, for {usdt} USDT', buy: 'in {to}, for {inr}' },
    locked: '{usdt} USDT locked',
    paid: { sell: 'The buyer paid', buy: 'You paid' },
    tore: { sell: 'You tore the slip', buy: 'The seller tore the slip' },
    going: '{usdt} USDT is going to the buyer',
    each: '₹{rate} each, fee inside.',
    share: 'Send the slip on WhatsApp',
    text: { sell: 'Sold {usdt} USDT for {inr} at Bhai’s window. {done}. {link}', buy: 'Bought {usdt} USDT for {inr} at Bhai’s window. {done}. {link}' },
    again: { sell: 'Sell again', buy: 'Buy again' },
    list: { orders: 'All orders', deals: 'All deals' },
    receipt: 'Receipt, PDF',
    receiptSoon: 'The receipt is being printed',
  },
  wait: {
    title: 'The seller locks the USDT',
    sub: 'You pay {inr} only after that.',
    price: 'The price is yours',
    priceNote: '₹{rate} each, it does not change',
    sends: 'The seller sends {usdt} USDT',
    sendsNote: 'to an address for this deal alone',
    locks: 'Bhai locks it for you',
    you: 'you pay {inr} from your own account',
    dont: 'Don’t pay yet',
    dontNote: 'Bhai writes to you the moment the USDT is locked. You can close the app.',
  },
  pay: {
    title: 'Pay by {time}',
    open: 'Pay the seller',
    final: 'Last minutes',
    finalNote: 'Paid already? Write the UTR now. Not paid yet? Don’t pay any more, the deal is closing.',
    how: 'How you pay',
    minutes: '{n} min',
    hours: '{n} hours',
    sameTime: 'Your time to pay stays the same.',
    missed: 'The payment with UTR {utr} did not count. Ask here in the chat before you pay again.',
    locked: '{usdt} USDT is locked for you. Pay from your own account.',
    name: 'Your UPI app must show this name',
    upi: 'UPI ID',
    holder: 'Account name',
    number: 'Account number',
    ifsc: 'IFSC',
    ifscBad: 'ask the seller to check it',
    remarks: 'Write in the remarks',
    copyUpi: 'Copy the UPI ID, then pay',
    copyNumber: 'Copy the number, then pay',
    pasteUpi: 'Copied. Open your UPI app, choose “To UPI ID” and paste it.',
    pasteNumber: 'Copied. Paste it in your bank app as a new payee.',
    qr: 'Or scan it with your phone',
    different: 'It shows another name',
    dont: 'Then don’t pay this UPI ID',
    dontNote: 'Write the name your app shows. You pay the seller’s bank account instead, and INRP2P checks the UPI ID.',
    shown: 'Name in your app',
    bankInstead: 'Pay the bank account instead',
    back: 'Back',
    large: 'Many banks let only a small first payment go to a new person, often up to ₹50,000 a day. Look at your limit before you start.',
    paid: 'Paid? Write the UTR here',
    utr: '{rail} number (UTR)',
    digits: '12 digits, on the receipt in your UPI app',
    letters: '16 to 22 letters and digits',
    where: '12 digits, in the transfer’s details in your bank app',
    otherRail: 'That looks like a {rail} number. Choose {rail} above.',
    notYet: 'That is not a {rail} number yet.',
    from: 'I paid from',
    addFrom: 'Only an account in your own name counts, and none is written down yet.',
    addFromKey: 'Add the account I pay from',
    go: 'I paid {name}',
    goBank: 'I paid {inr}',
    say: 'My app showed this name, and I paid from my own account.',
    sayBank: 'In one payment, from my own account.',
    photo: 'Add the receipt’s photo',
    photoRemove: 'Remove the photo',
    photoFailed: 'Your payment is on the slip. The photo did not go through, send it in the chat.',
    preparing: 'Bhai is writing down where to pay. A moment.',
  },
  paid: {
    title: 'You paid. It’s on the slip.',
    to: 'for your {usdt} USDT',
    you: 'You paid by {rail}',
    looks: 'The seller looks in their bank',
    tears: '{usdt} USDT comes to {to}',
    noAnswer: 'no answer? INRP2P steps in and checks',
    late: 'INRP2P is asking the seller',
    lateNote: '{rail} is slower than usual today',
    stays: 'This slip can’t be cancelled now',
    staysNote: '{usdt} USDT stays locked for you until it is settled.',
  },
  coming: {
    title: 'Your USDT is on its way',
    to: 'to {to}',
    saw: 'The seller got your rupees',
    sends: 'Bhai is sending {usdt} USDT',
    sendsNote: 'TRON takes about a minute',
  },
  back: {
    title: 'Your USDT is coming back',
    done: 'Your USDT is back',
    to: 'to your wallet, all of it',
    late: 'The buyer did not pay in time',
    unpaid: 'The buyer’s rupees did not come',
    goes: '{usdt} USDT is going back to you',
    went: '{usdt} USDT is in your wallet again',
    rest: 'Nothing to do',
    restNote: 'Nobody keeps anything of yours.',
  },
  closed: {
    title: 'This slip is closed',
    notSent: 'The USDT did not come in time, so the price was let go.',
    notSentNote: 'Sent it late? It is not lost, INRP2P sends it back.',
    notLocked: 'The seller did not lock the USDT in time.',
    notLockedNote: 'Nothing was taken from you. Don’t pay anybody for it now.',
    late: 'The time to pay ran out.',
    lateNote: 'Don’t pay now. Paid already? Tell Bhai, he brings a person from INRP2P.',
    unpaid: 'The rupees did not reach the seller.',
    unpaidNote: 'Don’t pay again. If the money left your bank, send INRP2P the statement here in the chat.',
    other: 'The deal did not happen.',
    otherNote: 'If anything looks wrong, ask Bhai: he brings a person from INRP2P.',
  },
  held: {
    title: 'Paused for a check',
    note: 'Nothing is lost',
    noteBody: 'INRP2P is looking at something. The deal goes on from this very place.',
    notYours: 'The rupees came from an account that is not in your name. They go back to it, and INRP2P writes to you in the chat.',
    needs: 'the deal needs {usdt} USDT',
    chat: 'INRP2P writes to you here, in the chat.',
    dont: 'Don’t pay now',
    dontNote: 'Paid already? Write its UTR in the chat, and INRP2P looks for it.',
  },
  more: {
    title: 'All about this deal',
    ref: 'Slip',
    rate: '1 USDT',
    fee: 'TRON’s fee, counted in',
    opened: 'Opened',
    to: { sell: 'Rupees to', buy: 'USDT to' },
    tx: 'On TRON',
    rateBoard: 'This deal’s rate',
  },
  sms: {
    offer: 'Let Bhai read your bank’s SMS',
    offerNote: 'Start before the money comes. Android asks you first, then Bhai checks the amount and the sender.',
    wait: 'Wait for the SMS',
    again: 'Read another SMS',
    match: 'Your bank’s SMS: {inr} came',
    differs: 'Your bank says {inr}, not {expected}. Don’t tear the slip.',
    notThis: 'That SMS is not about this money.',
    from: 'From',
    account: 'Account',
    same: 'same as on the slip',
    notSame: 'not the one on the slip',
    care: 'Trust it only if your bank’s name sent it, like HDFCBK, never a phone number.',
    unasked: 'Bhai can’t vouch for this SMS',
    unaskedNote: 'It did not come from a wait you started here. Look in your bank app before you tear.',
  },
  chat: {
    title: { sell: 'Chat with the buyer', buy: 'Chat with the seller' },
    write: { sell: 'Write to the buyer', buy: 'Write to the seller' },
    attach: 'Attach a receipt or a picture',
    remove: 'Remove the file',
    rule: 'Never share an OTP or a PIN with anyone.',
    them: { sell: 'Buyer', buy: 'Seller' },
    inrp2p: 'INRP2P',
    you: 'You',
    joined: 'A person from INRP2P is here',
    called: 'A person from INRP2P is on the way',
    youCalled: 'You called INRP2P',
    theyCalled: { sell: 'The buyer called INRP2P', buy: 'The seller called INRP2P' },
    receipt: 'Payment receipt',
    picture: 'A picture is not money. Look in your bank app.',
    closed: 'The deal closed more than a week ago. The chat stays as it was.',
    fresh: '{n} new',
    file: 'Open {name}',
  },
  bhai: {
    send: { led: 'SEND {usdt} USDT', line: 'To the address on the slip. I see it land by myself.' },
    wait: { led: 'DON’T PAY YET', line: 'The seller locks the USDT first. I tell you when it is in.' },
    locked: {
      sell: { led: '{usdt} USDT LOCKED', line: 'Now the buyer pays you. Tear nothing until the rupees are in your bank.' },
      buy: { led: '{usdt} USDT LOCKED', line: 'It waits for you. Pay the seller from your own account.' },
    },
    filed: {
      sell: { led: 'CHECK YOUR BANK', line: 'They say they paid. Look in your bank app, not at a screenshot.' },
      buy: { led: 'GOT YOUR UTR', line: 'The seller looks in their bank now. The USDT stays locked for you.' },
    },
    review: { led: 'INRP2P CHECKS', line: 'The USDT stays locked until it is settled. Write here what can help.' },
    done: {
      sell: { led: 'DONE', line: 'The rupees are with you, the USDT is with the buyer. Good doing business with you.' },
      buy: { led: 'DONE', line: 'The USDT is in your wallet. Good doing business with you.' },
    },
    back: { led: 'COMING BACK', line: 'They did not pay, so your USDT goes back to your wallet.' },
    closed: { led: 'SLIP CLOSED', line: 'This one did not happen. We write a new one whenever you want.' },
    leaves: {
      them: { led: 'STAY HERE', line: 'They want to go outside INRP2P. Out there nobody holds the money for you.' },
      you: { led: 'STAY HERE', line: 'Keep it in this chat. Outside INRP2P nobody holds the money for you.' },
    },
    cancels: {
      them: { led: 'WAIT', line: 'They want to cancel. If money has already moved, say no and ask me.' },
      you: { led: 'PAID ALREADY?', line: 'Then don’t cancel. The USDT stays locked, and I bring a person from INRP2P.' },
    },
  },
};

const hi: DealWords = {
  page: { sell: '{usdt} USDT बेचें', buy: '{usdt} USDT ख़रीदें' },
  other: { sell: 'ख़रीदार', buy: 'विक्रेता' },
  now: 'अभी',
  then: 'फिर',
  by: '{time} तक',
  at: '{time} पर',
  copy: 'कॉपी करें',
  copied: 'कॉपी हुआ',
  cannot: 'यह कदम वही कर सकता है जिसे इस खाते से सौदा करने का अधिकार है।',
  send: {
    title: '{time} तक भेजें',
    open: '{usdt} USDT भेजें',
    over: 'भेजने का समय निकल गया',
    to: 'उस पते पर जो भाई ने सिर्फ़ इसी सौदे के लिए बनाया है',
    address: 'पता, TRON (TRC20)',
    qr: 'सौदे का पता, कोड में',
    copyAddress: 'पता कॉपी करें',
    copyAmount: 'रकम कॉपी करें',
    fee: 'TRON की फ़ीस इसी में शामिल है: {fee} USDT',
    net: 'सिर्फ़ TRON, TRC20 पर',
    netNote: 'दूसरे नेटवर्क पर भेजे तो खो जाएँगे',
    from: 'अपने वॉलेट या एक्सचेंज से',
    fromNote: 'Binance और Bybit से भी चलेगा',
    only: 'अपने वॉलेट {wallet} से',
    onlyNote: 'किसी और वॉलेट या एक्सचेंज से भेजे, तो INRP2P के देखने तक सौदा रुका रहेगा',
    after: 'इसके बाद कुछ दबाना नहीं',
    afterNote: 'USDT आते ही भाई ख़ुद देख लेता है। फिर ख़रीदार आपके बैंक में {inr} भेजता है।',
    late: 'अब मत भेजें',
    lateNote: 'पहले ही भेज दिए? भाई अब भी देख रहा है, वे खोएँगे नहीं।',
    show: 'पता दिखाओ',
    showNote: 'वहाँ USDT लॉक होने के बाद ही ख़रीदार पैसे भेजता है। समय पर न भेजे, तो USDT आपको वापस मिलते हैं।',
    rest: 'बाक़ी USDT भेजें',
    part: '{usdt} USDT पहुँच गए',
    partNote: 'बाक़ी भी इसी पते पर भेजें',
  },
  apart: {
    before: 'यहाँ आए {usdt} USDT गिने नहीं गए',
    beforeNote: 'ये सौदे की ज़रूरत से ज़्यादा हैं, या किसी और के वॉलेट से आए हैं। INRP2P देख रहा है। दोबारा भेजने से पहले चैट में पूछें।',
    after: 'इस पते पर {usdt} USDT और आए',
    afterNote: 'ये इस सौदे का हिस्सा नहीं हैं। INRP2P इन्हें देख रहा है, और सौदा चलता रहेगा।',
  },
  seen: {
    title: 'आपके USDT आ गए',
    to: 'उस पते पर जो सिर्फ़ इसी सौदे का है',
    landed: '{usdt} USDT पहुँचे',
    look: 'TRON पर देखें',
    confirming: 'TRON पुष्टि कर रहा है',
    confirmingNote: 'क़रीब एक मिनट',
    next: 'ख़रीदार आपके बैंक में {inr} भेजेगा',
  },
  pays: {
    title: '{time} तक रुपये',
    open: 'रुपये आ रहे हैं',
    final: 'ख़रीदार देर कर रहा है',
    to: '{to} में, आपके {usdt} USDT के बदले',
    locked: 'भाई ने आपके {usdt} USDT लॉक किए',
    lockedNote: 'सिर्फ़ इसी सौदे के पते में',
    paying: 'ख़रीदार पैसे भेज रहा है',
    payingBy: '{rail} से, अपने ही खाते से',
    payingOwn: 'अपने ही खाते से',
    lands: '{inr} आपके बैंक में आएँगे',
    look: 'आप देखकर पर्ची फाड़ेंगे',
    wait: 'अभी मत फाड़ें',
    waitNote: 'रुपये भेजे जाते ही भाई आपको बता देगा। ऐप बंद कर सकते हैं।',
    finalNote: '{time} तक भी न बताया कि पैसे भेज दिए, तो आपके {usdt} USDT आपको वापस मिलेंगे।',
    missed: 'एक पेमेंट गिना नहीं गया',
    missedNote: 'INRP2P ख़रीदार से बात कर रहा है',
  },
  check: {
    title: 'बैंक में आ गए?',
    from: 'किससे',
    fromLabel: 'भेजने वाले का नाम, जैसा बैंक में दिखे',
    fromHint: 'बैंक ऐप वाला नाम',
    utr: 'UTR',
    paid: '{rail} का समय',
    paidAny: 'भेजने का समय',
    answer: 'जवाब इस समय तक',
    picture: 'उनकी रसीद देखें',
    late: '{rail} में आज ज़्यादा समय लग रहा है। INRP2P देख रहा है।',
    look: 'अपना बैंक ऐप खोलकर देखें।',
    rule: 'पूरी रकम आ गई? लिखें किसने भेजी, और पर्ची फाड़ें। स्क्रीनशॉट पैसा नहीं होता।',
    tear: 'फाड़ें और USDT दें',
    tearNote: '{usdt} USDT ख़रीदार को जाएँगे',
    locked: 'पहले लिखें, पैसे किससे आए',
    not: 'अभी बैंक में नहीं आए',
    other: 'बिना फाड़े USDT दें',
    sure: 'फिर से दबाएँ: {usdt} USDT ख़रीदार को जाएँगे',
    close: 'नाम ख़रीदार के नाम जैसा है, पर वही नहीं। INRP2P जाँच रहा है, और आपके USDT लॉक हैं।',
    wrong: 'यह ख़रीदार का खाता नहीं है। ये पैसे ख़र्च न करें, ये भेजने वाले को वापस जाएँगे। आपके USDT लॉक हैं।',
  },
  not: {
    title: 'बैंक में क्या दिख रहा है?',
    reasons: { NO_CREDIT: 'कुछ नहीं आया', WRONG_AMOUNT: 'दूसरी रकम आई', OTHER: 'कुछ और' },
    note: 'INRP2P को क्या पता होना चाहिए',
    example: { NO_CREDIT: 'जैसे: इस UTR से कुछ नहीं आया', WRONG_AMOUNT: 'जैसे: 2:09 पर सिर्फ़ ₹30,000 आए', OTHER: 'क्या गड़बड़ है, लिखें' },
    line: 'UPI और IMPS कुछ सेकंड में आते हैं, NEFT में कुछ घंटे लग सकते हैं। INRP2P बैंकों से पूछता है, तब तक आपके {usdt} USDT लॉक हैं। आपका लिखा ख़रीदार नहीं देखता।',
    go: 'INRP2P को बताओ',
    keep: 'और रुकें',
  },
  review: {
    title: { sell: 'INRP2P जाँच रहा है', buy: 'विक्रेता को पैसे नहीं दिखे' },
    sub: { sell: 'फ़ैसला होने तक आपके {usdt} USDT लॉक हैं।', buy: 'फ़ैसला होने तक {usdt} USDT आपके लिए लॉक हैं।' },
    said: { NO_CREDIT: 'आपने बताया कि कुछ नहीं आया', WRONG_AMOUNT: 'आपने बताया कि दूसरी रकम आई', OTHER: 'आपने बताया कि कुछ गड़बड़ है' },
    theySaid: { NO_CREDIT: 'विक्रेता कहता है कि कुछ नहीं आया', WRONG_AMOUNT: 'विक्रेता कहता है कि दूसरी रकम आई', OTHER: 'विक्रेता कहता है कि कुछ गड़बड़ है' },
    answered: 'ख़रीदार ने जानकारी भेजी',
    waiting: 'ख़रीदार की जानकारी का इंतज़ार है',
    checking: 'INRP2P बैंकों से पूछ रहा है',
    decides: 'आपके बैंक में जो दिखेगा, INRP2P उसी से फ़ैसला करेगा',
    rest: 'अभी कुछ करना नहीं है',
    restNote: 'INRP2P यहीं चैट में आपसे बैंक स्टेटमेंट माँग सकता है।',
    after: 'पैसे आ गए',
    yours: 'ढूँढने में INRP2P की मदद करें',
    label: 'INRP2P के लिए',
    example: 'जैसे: HDFC ••4821 से IMPS, 2:02 पर',
    private: 'इसे सिर्फ़ INRP2P पढ़ता है। पैसे दोबारा कभी न भेजें।',
    go: 'INRP2P को भेजें',
    sent: 'आपकी जानकारी INRP2P के पास है',
    change: 'बदलें',
    keep: 'वैसा ही रहने दें',
  },
  done: {
    title: '{minutes} मिनट में पूरा',
    quick: 'एक मिनट में पूरा',
    plain: 'सौदा पूरा',
    to: { sell: '{to} में, {usdt} USDT के बदले', buy: '{to} में, {inr} के बदले' },
    locked: '{usdt} USDT लॉक हुए',
    paid: { sell: 'ख़रीदार ने पैसे भेजे', buy: 'आपने पैसे भेजे' },
    tore: { sell: 'आपने पर्ची फाड़ी', buy: 'विक्रेता ने पर्ची फाड़ी' },
    going: '{usdt} USDT ख़रीदार को जा रहे हैं',
    each: '₹{rate} का भाव, फ़ीस शामिल।',
    share: 'पर्ची WhatsApp पर भेजें',
    text: { sell: 'भाई की खिड़की पर {usdt} USDT बेचे, {inr} मिले। {done}। {link}', buy: 'भाई की खिड़की से {usdt} USDT ख़रीदे, {inr} में। {done}। {link}' },
    again: { sell: 'फिर बेचें', buy: 'फिर ख़रीदें' },
    list: { orders: 'सारे ऑर्डर', deals: 'सारे सौदे' },
    receipt: 'रसीद, PDF',
    receiptSoon: 'रसीद छप रही है',
  },
  wait: {
    title: 'विक्रेता USDT लॉक कर रहा है',
    sub: 'उसके बाद ही आप {inr} देंगे।',
    price: 'भाव आपका है',
    priceNote: '₹{rate} का, बदलेगा नहीं',
    sends: 'विक्रेता {usdt} USDT भेज रहा है',
    sendsNote: 'सिर्फ़ इसी सौदे के पते पर',
    locks: 'भाई इन्हें आपके लिए लॉक करेगा',
    you: 'आप अपने खाते से {inr} देंगे',
    dont: 'अभी पैसे मत भेजें',
    dontNote: 'USDT लॉक होते ही भाई आपको बता देगा। ऐप बंद कर सकते हैं।',
  },
  pay: {
    title: '{time} तक पैसे भेजें',
    open: 'विक्रेता को पैसे भेजें',
    final: 'आख़िरी मिनट',
    finalNote: 'पैसे भेज दिए? तो अभी UTR लिखें। नहीं भेजे? तो अब मत भेजें, सौदा बंद हो रहा है।',
    how: 'पैसे कैसे देंगे',
    minutes: '{n} मिनट',
    hours: '{n} घंटे',
    sameTime: 'पैसे भेजने का समय वही रहेगा।',
    missed: 'UTR {utr} वाला पेमेंट गिना नहीं गया। दोबारा भेजने से पहले यहीं चैट में पूछें।',
    locked: '{usdt} USDT आपके लिए लॉक हैं। अपने ही खाते से पैसे भेजें।',
    name: 'आपके UPI ऐप में यही नाम दिखना चाहिए',
    upi: 'UPI ID',
    holder: 'खाते का नाम',
    number: 'खाता नंबर',
    ifsc: 'IFSC',
    ifscBad: 'विक्रेता से पक्का कर लें',
    remarks: 'रिमार्क में लिखें',
    copyUpi: 'UPI ID कॉपी करें, फिर पैसे भेजें',
    copyNumber: 'नंबर कॉपी करें, फिर पैसे भेजें',
    pasteUpi: 'कॉपी हुआ। UPI ऐप खोलें, “UPI ID पर भेजें” चुनें और पेस्ट करें।',
    pasteNumber: 'कॉपी हुआ। बैंक ऐप में नए खाते की जगह पेस्ट करें।',
    qr: 'या फ़ोन से स्कैन करें',
    different: 'दूसरा नाम दिख रहा है',
    dont: 'तो इस UPI ID पर पैसे मत भेजें',
    dontNote: 'ऐप में जो नाम दिखे, लिखें। आप विक्रेता के बैंक खाते में पैसे भेजेंगे, और INRP2P इस UPI ID की जाँच करेगा।',
    shown: 'ऐप में दिखा नाम',
    bankInstead: 'बैंक खाते में भेजूँगा',
    back: 'वापस',
    large: 'कई बैंक नए व्यक्ति को पहली बार थोड़ी ही रकम भेजने देते हैं, अक्सर दिन में ₹50,000 तक। शुरू करने से पहले अपनी सीमा देख लें।',
    paid: 'पैसे भेज दिए? UTR यहाँ लिखें',
    utr: '{rail} का नंबर (UTR)',
    digits: '12 अंक, UPI ऐप की रसीद पर',
    letters: '16 से 22 अक्षर और अंक',
    where: '12 अंक, बैंक ऐप में पेमेंट के ब्योरे में',
    otherRail: 'यह {rail} का नंबर लगता है। ऊपर {rail} चुनें।',
    notYet: 'यह अभी {rail} का पूरा नंबर नहीं है।',
    from: 'मैंने इससे भेजे',
    addFrom: 'सिर्फ़ आपके अपने नाम का खाता गिना जाता है, और अभी कोई लिखा नहीं है।',
    addFromKey: 'वह खाता जोड़ें जिससे पैसे भेजेंगे',
    go: '{name} को पैसे भेज दिए',
    goBank: '{inr} भेज दिए',
    say: 'मेरे ऐप में यही नाम था, और पैसे मेरे अपने खाते से गए।',
    sayBank: 'एक ही बार में, अपने ही खाते से।',
    photo: 'रसीद की फ़ोटो जोड़ें',
    photoRemove: 'फ़ोटो हटाएँ',
    photoFailed: 'आपका पेमेंट पर्ची पर है। फ़ोटो नहीं गई, उसे चैट में भेज दें।',
    preparing: 'भाई लिख रहा है कि पैसे कहाँ भेजने हैं। एक पल।',
  },
  paid: {
    title: 'पैसे भेजे, पर्ची पर लिख लिया',
    to: 'आपके {usdt} USDT के लिए',
    you: 'आपने {rail} से पैसे भेजे',
    looks: 'विक्रेता अपना बैंक देख रहा है',
    tears: '{usdt} USDT {to} में आएँगे',
    noAnswer: 'जवाब नहीं आया? तो INRP2P ख़ुद जाँचेगा',
    late: 'INRP2P विक्रेता से पूछ रहा है',
    lateNote: '{rail} में आज ज़्यादा समय लग रहा है',
    stays: 'यह पर्ची अब रद्द नहीं हो सकती',
    staysNote: 'फ़ैसला होने तक {usdt} USDT आपके लिए लॉक हैं।',
  },
  coming: {
    title: 'आपके USDT आ रहे हैं',
    to: '{to} में',
    saw: 'विक्रेता को आपके रुपये मिल गए',
    sends: 'भाई {usdt} USDT भेज रहा है',
    sendsNote: 'TRON पर क़रीब एक मिनट लगता है',
  },
  back: {
    title: 'आपके USDT लौट रहे हैं',
    done: 'आपके USDT लौट आए',
    to: 'आपके वॉलेट में, पूरे के पूरे',
    late: 'ख़रीदार ने समय पर पैसे नहीं भेजे',
    unpaid: 'ख़रीदार के रुपये नहीं आए',
    goes: '{usdt} USDT आपके पास लौट रहे हैं',
    went: '{usdt} USDT फिर आपके वॉलेट में हैं',
    rest: 'कुछ करना नहीं है',
    restNote: 'आपका कुछ भी कोई नहीं रखता।',
  },
  closed: {
    title: 'यह पर्ची बंद है',
    notSent: 'USDT समय पर नहीं आए, इसलिए भाव छोड़ दिया गया।',
    notSentNote: 'देर से भेजे थे? वे खोए नहीं हैं, INRP2P उन्हें वापस भेजेगा।',
    notLocked: 'विक्रेता ने समय पर USDT लॉक नहीं किए।',
    notLockedNote: 'आपका कुछ नहीं गया। अब इसके लिए किसी को पैसे मत भेजें।',
    late: 'पैसे भेजने का समय निकल गया।',
    lateNote: 'अब मत भेजें। पहले ही भेज दिए? भाई को बताएँ, वह INRP2P के किसी इंसान को बुलाएगा।',
    unpaid: 'रुपये विक्रेता तक नहीं पहुँचे।',
    unpaidNote: 'दोबारा मत भेजें। बैंक से पैसे कट गए हों, तो यहीं चैट में INRP2P को स्टेटमेंट भेजें।',
    other: 'यह सौदा नहीं हुआ।',
    otherNote: 'कुछ ग़लत लगे तो भाई से पूछें: वह INRP2P के किसी इंसान को बुलाएगा।',
  },
  held: {
    title: 'जाँच के लिए रुका है',
    note: 'कुछ नहीं खोया',
    noteBody: 'INRP2P कुछ देख रहा है। सौदा यहीं से आगे बढ़ेगा।',
    notYours: 'रुपये ऐसे खाते से आए जो आपके नाम का नहीं है। वे उसी खाते में लौटेंगे, और INRP2P आपको चैट में लिखेगा।',
    needs: 'सौदे में {usdt} USDT चाहिए',
    chat: 'INRP2P आपको यहीं चैट में लिखेगा।',
    dont: 'अभी पैसे मत भेजें',
    dontNote: 'पहले ही भेज दिए? उनका UTR चैट में लिखें, INRP2P उन्हें ढूँढेगा।',
  },
  more: {
    title: 'इस सौदे की सारी बातें',
    ref: 'पर्ची',
    rate: '1 USDT',
    fee: 'TRON की फ़ीस, इसी में शामिल',
    opened: 'खुली',
    to: { sell: 'रुपये यहाँ', buy: 'USDT यहाँ' },
    tx: 'TRON पर',
    rateBoard: 'इस सौदे का भाव',
  },
  sms: {
    offer: 'भाई को बैंक का SMS पढ़ने दें',
    offerNote: 'पैसे आने से पहले शुरू करें। Android पहले आपसे पूछता है, फिर भाई रकम और भेजने वाले को मिलाता है।',
    wait: 'SMS का इंतज़ार करो',
    again: 'दूसरा SMS पढ़ो',
    match: 'आपके बैंक का SMS: {inr} आए',
    differs: 'आपका बैंक {inr} कहता है, {expected} नहीं। पर्ची मत फाड़ें।',
    notThis: 'यह SMS इन पैसों का नहीं है।',
    from: 'किससे',
    account: 'खाता',
    same: 'वही जो पर्ची पर है',
    notSame: 'वह नहीं जो पर्ची पर है',
    care: 'इसे तभी मानें जब बैंक के नाम से आया हो, जैसे HDFCBK, किसी फ़ोन नंबर से नहीं।',
    unasked: 'भाई इस SMS की गारंटी नहीं दे सकता',
    unaskedNote: 'यह उस इंतज़ार से नहीं आया जो आपने यहाँ शुरू किया था। फाड़ने से पहले बैंक ऐप देखें।',
  },
  chat: {
    title: { sell: 'ख़रीदार से चैट', buy: 'विक्रेता से चैट' },
    write: { sell: 'ख़रीदार को लिखें', buy: 'विक्रेता को लिखें' },
    attach: 'रसीद या फ़ोटो जोड़ें',
    remove: 'फ़ाइल हटाएँ',
    rule: 'OTP या PIN किसी को न बताएँ।',
    them: { sell: 'ख़रीदार', buy: 'विक्रेता' },
    inrp2p: 'INRP2P',
    you: 'आप',
    joined: 'INRP2P का एक इंसान यहाँ है',
    called: 'INRP2P का एक इंसान आ रहा है',
    youCalled: 'आपने INRP2P को बुलाया',
    theyCalled: { sell: 'ख़रीदार ने INRP2P को बुलाया', buy: 'विक्रेता ने INRP2P को बुलाया' },
    receipt: 'पेमेंट की रसीद',
    picture: 'फ़ोटो पैसा नहीं होती। अपने बैंक ऐप में देखें।',
    closed: 'सौदा एक हफ़्ते से ज़्यादा पहले बंद हुआ। चैट वैसी ही रखी है।',
    fresh: '{n} नए',
    file: '{name} खोलें',
  },
  bhai: {
    send: { led: '{usdt} USDT भेजें', line: 'पर्ची पर लिखे पते पर। आते ही मैं ख़ुद देख लूँगा।' },
    wait: { led: 'अभी पैसे मत भेजें', line: 'पहले विक्रेता USDT लॉक करता है। लॉक होते ही बताता हूँ।' },
    locked: {
      sell: { led: '{usdt} USDT लॉक', line: 'अब ख़रीदार पैसे भेजेगा। रुपये बैंक में आने तक पर्ची मत फाड़िए।' },
      buy: { led: '{usdt} USDT लॉक', line: 'ये आपके इंतज़ार में हैं। अपने खाते से विक्रेता को पैसे भेजिए।' },
    },
    filed: {
      sell: { led: 'बैंक देखिए', line: 'वे कहते हैं, पैसे भेज दिए। स्क्रीनशॉट नहीं, अपना बैंक ऐप देखिए।' },
      buy: { led: 'UTR मिल गया', line: 'विक्रेता अब अपना बैंक देख रहा है। USDT आपके लिए लॉक हैं।' },
    },
    review: { led: 'INRP2P जाँच रहा है', line: 'फ़ैसला होने तक USDT लॉक हैं। जो काम आए, यहाँ लिखिए।' },
    done: {
      sell: { led: 'सौदा पूरा', line: 'रुपये आपके पास, USDT ख़रीदार के पास। आपके साथ काम करके अच्छा लगा।' },
      buy: { led: 'सौदा पूरा', line: 'USDT आपके वॉलेट में हैं। आपके साथ काम करके अच्छा लगा।' },
    },
    back: { led: 'USDT लौट रहे हैं', line: 'उन्होंने पैसे नहीं भेजे, इसलिए USDT आपके वॉलेट में लौटते हैं।' },
    closed: { led: 'पर्ची बंद', line: 'यह सौदा नहीं हुआ। जब कहें, नई पर्ची लिखते हैं।' },
    leaves: {
      them: { led: 'यहीं रहिए', line: 'वे INRP2P से बाहर जाना चाहते हैं। वहाँ आपके पैसे कोई नहीं सँभालता।' },
      you: { led: 'यहीं रहिए', line: 'बात इसी चैट में रखिए। INRP2P से बाहर आपके पैसे कोई नहीं सँभालता।' },
    },
    cancels: {
      them: { led: 'रुकिए', line: 'वे रद्द करना चाहते हैं। पैसे जा चुके हों तो मना कीजिए और मुझसे पूछिए।' },
      you: { led: 'पैसे भेज दिए?', line: 'तो रद्द मत कीजिए। USDT लॉक रहेंगे, और मैं INRP2P के किसी इंसान को बुलाता हूँ।' },
    },
  },
};

const hg: DealWords = {
  page: { sell: '{usdt} USDT bechein', buy: '{usdt} USDT kharidein' },
  other: { sell: 'buyer', buy: 'seller' },
  now: 'abhi',
  then: 'phir',
  by: '{time} tak',
  at: '{time} par',
  copy: 'Copy karein',
  copied: 'Copy hua',
  cannot: 'Yeh step wahi kar sakta hai jise is account se deal karne ka haq hai.',
  send: {
    title: '{time} tak bhejein',
    open: '{usdt} USDT bhejein',
    over: 'Bhejne ka time nikal gaya',
    to: 'us address par jo Bhai ne sirf isi deal ke liye banaya hai',
    address: 'Address, TRON (TRC20)',
    qr: 'Deal ka address, code mein',
    copyAddress: 'Address copy karein',
    copyAmount: 'Amount copy karein',
    fee: 'TRON ki fee isi mein included hai: {fee} USDT',
    net: 'Sirf TRON, TRC20 par',
    netNote: 'doosre network par bheje toh kho jayenge',
    from: 'Apne wallet ya exchange se',
    fromNote: 'Binance aur Bybit se bhi chalega',
    only: 'Apne wallet {wallet} se',
    onlyNote: 'kisi aur wallet ya exchange se bheje, toh INRP2P ke dekhne tak deal ruki rahegi',
    after: 'Iske baad kuch dabana nahi',
    afterNote: 'USDT aate hi Bhai khud dekh leta hai. Phir buyer aapke bank mein {inr} bhejta hai.',
    late: 'Ab mat bhejein',
    lateNote: 'Pehle hi bhej diye? Bhai ab bhi dekh raha hai, woh khoyenge nahi.',
    show: 'Address dikhao',
    showNote: 'Wahan USDT lock hone ke baad hi buyer paise bhejta hai. Time par na bheje, toh USDT aapko wapas milte hain.',
    rest: 'Baaki USDT bhejein',
    part: '{usdt} USDT pahunch gaye',
    partNote: 'baaki bhi isi address par bhejein',
  },
  apart: {
    before: 'Yahan aaye {usdt} USDT gine nahi gaye',
    beforeNote: 'Yeh deal ki zaroorat se zyada hain, ya kisi aur ke wallet se aaye hain. INRP2P dekh raha hai. Dobara bhejne se pehle chat mein poochein.',
    after: 'Is address par {usdt} USDT aur aaye',
    afterNote: 'Yeh is deal ka hissa nahi hain. INRP2P inhe dekh raha hai, aur deal chalti rahegi.',
  },
  seen: {
    title: 'Aapke USDT aa gaye',
    to: 'us address par jo sirf isi deal ka hai',
    landed: '{usdt} USDT pahunche',
    look: 'TRON par dekhein',
    confirming: 'TRON confirm kar raha hai',
    confirmingNote: 'kareeb ek minute',
    next: 'buyer aapke bank mein {inr} bhejega',
  },
  pays: {
    title: '{time} tak rupaye',
    open: 'Rupaye aa rahe hain',
    final: 'Buyer late ho raha hai',
    to: '{to} mein, aapke {usdt} USDT ke badle',
    locked: 'Bhai ne aapke {usdt} USDT lock kiye',
    lockedNote: 'sirf isi deal ke address mein',
    paying: 'Buyer paise bhej raha hai',
    payingBy: '{rail} se, apne hi account se',
    payingOwn: 'apne hi account se',
    lands: '{inr} aapke bank mein aayenge',
    look: 'aap dekhkar parchi phaadenge',
    wait: 'Abhi mat phaadein',
    waitNote: 'Rupaye bheje jaate hi Bhai aapko bata dega. App band kar sakte hain.',
    finalNote: '{time} tak bhi na bataya ki paise bhej diye, toh aapke {usdt} USDT aapko wapas milenge.',
    missed: 'Ek payment count nahi hua',
    missedNote: 'INRP2P buyer se baat kar raha hai',
  },
  check: {
    title: 'Bank mein aa gaye?',
    from: 'Kisse',
    fromLabel: 'Bhejne wale ka naam, jaisa bank mein dikhe',
    fromHint: 'bank app wala naam',
    utr: 'UTR',
    paid: '{rail} ka time',
    paidAny: 'Bhejne ka time',
    answer: 'Jawab is time tak',
    picture: 'Unki receipt dekhein',
    late: '{rail} mein aaj zyada time lag raha hai. INRP2P dekh raha hai.',
    look: 'Apna bank app kholkar dekhein.',
    rule: 'Poora amount aa gaya? Likhein kisne bheja, aur parchi phaadein. Screenshot paisa nahi hota.',
    tear: 'Phaadein, USDT dein',
    tearNote: '{usdt} USDT buyer ko jayenge',
    locked: 'Pehle likhein, paise kisse aaye',
    not: 'Abhi bank mein nahi aaye',
    other: 'Bina phaade USDT dein',
    sure: 'Phir se dabaayein: {usdt} USDT buyer ko jayenge',
    close: 'Naam buyer ke naam jaisa hai, par wahi nahi. INRP2P check kar raha hai, aur aapke USDT lock hain.',
    wrong: 'Yeh buyer ka account nahi hai. Yeh paise kharch na karein, yeh bhejne wale ko wapas jayenge. Aapke USDT lock hain.',
  },
  not: {
    title: 'Bank mein kya dikh raha hai?',
    reasons: { NO_CREDIT: 'Kuch nahi aaya', WRONG_AMOUNT: 'Doosra amount aaya', OTHER: 'Kuch aur' },
    note: 'INRP2P ko kya pata hona chahiye',
    example: { NO_CREDIT: 'jaise: is UTR se kuch nahi aaya', WRONG_AMOUNT: 'jaise: 2:09 pm par sirf ₹30,000 aaye', OTHER: 'kya gadbad hai, likhein' },
    line: 'UPI aur IMPS kuch second mein aate hain, NEFT mein kuch ghante lag sakte hain. INRP2P bank se poochta hai, tab tak aapke {usdt} USDT lock hain. Aapka likha buyer nahi dekhta.',
    go: 'INRP2P ko batao',
    keep: 'Aur rukein',
  },
  review: {
    title: { sell: 'INRP2P check kar raha hai', buy: 'Seller ko paise nahi dikhe' },
    sub: { sell: 'Faisla hone tak aapke {usdt} USDT lock hain.', buy: 'Faisla hone tak {usdt} USDT aapke liye lock hain.' },
    said: { NO_CREDIT: 'Aapne bataya ki kuch nahi aaya', WRONG_AMOUNT: 'Aapne bataya ki doosra amount aaya', OTHER: 'Aapne bataya ki kuch gadbad hai' },
    theySaid: { NO_CREDIT: 'Seller kehta hai ki kuch nahi aaya', WRONG_AMOUNT: 'Seller kehta hai ki doosra amount aaya', OTHER: 'Seller kehta hai ki kuch gadbad hai' },
    answered: 'Buyer ne details bheji',
    waiting: 'Buyer ki details ka intezaar hai',
    checking: 'INRP2P bank se pooch raha hai',
    decides: 'aapke bank mein jo dikhega, INRP2P usi se faisla karega',
    rest: 'Abhi kuch karna nahi hai',
    restNote: 'INRP2P yahin chat mein aapse bank statement maang sakta hai.',
    after: 'Paise aa gaye',
    yours: 'Dhoondhne mein INRP2P ki madad karein',
    label: 'INRP2P ke liye',
    example: 'jaise: HDFC ••4821 se IMPS, 2:02 pm par',
    private: 'Ise sirf INRP2P padhta hai. Paise dobara kabhi na bhejein.',
    go: 'INRP2P ko bhejein',
    sent: 'Aapki details INRP2P ke paas hain',
    change: 'Badlein',
    keep: 'Waisa hi rehne dein',
  },
  done: {
    title: '{minutes} minute mein done',
    quick: 'Ek minute mein done',
    plain: 'Deal done',
    to: { sell: '{to} mein, {usdt} USDT ke badle', buy: '{to} mein, {inr} ke badle' },
    locked: '{usdt} USDT lock hue',
    paid: { sell: 'Buyer ne paise bheje', buy: 'Aapne paise bheje' },
    tore: { sell: 'Aapne parchi phaadi', buy: 'Seller ne parchi phaadi' },
    going: '{usdt} USDT buyer ko ja rahe hain',
    each: '₹{rate} ka rate, fee included.',
    share: 'Parchi WhatsApp par bhejein',
    text: { sell: 'Bhai ki khidki par {usdt} USDT beche, {inr} mile. {done}. {link}', buy: 'Bhai ki khidki se {usdt} USDT kharide, {inr} mein. {done}. {link}' },
    again: { sell: 'Phir bechein', buy: 'Phir kharidein' },
    list: { orders: 'Saare orders', deals: 'Saari deals' },
    receipt: 'Receipt, PDF',
    receiptSoon: 'Receipt chhap rahi hai',
  },
  wait: {
    title: 'Seller USDT lock kar raha hai',
    sub: 'Uske baad hi aap {inr} denge.',
    price: 'Price aapka hai',
    priceNote: '₹{rate} ka, badlega nahi',
    sends: 'Seller {usdt} USDT bhej raha hai',
    sendsNote: 'sirf isi deal ke address par',
    locks: 'Bhai inhe aapke liye lock karega',
    you: 'aap apne account se {inr} denge',
    dont: 'Abhi paise mat bhejein',
    dontNote: 'USDT lock hote hi Bhai aapko bata dega. App band kar sakte hain.',
  },
  pay: {
    title: '{time} tak paise bhejein',
    open: 'Seller ko paise bhejein',
    final: 'Aakhri minute',
    finalNote: 'Paise bhej diye? Toh abhi UTR likhein. Nahi bheje? Toh ab mat bhejein, deal band ho rahi hai.',
    how: 'Paise kaise denge',
    minutes: '{n} min',
    hours: '{n} ghante',
    sameTime: 'Paise bhejne ka time wahi rahega.',
    missed: 'UTR {utr} wala payment count nahi hua. Dobara bhejne se pehle yahin chat mein poochein.',
    locked: '{usdt} USDT aapke liye lock hain. Apne hi account se paise bhejein.',
    name: 'Aapke UPI app mein yahi naam dikhna chahiye',
    upi: 'UPI ID',
    holder: 'Account ka naam',
    number: 'Account number',
    ifsc: 'IFSC',
    ifscBad: 'seller se pakka kar lein',
    remarks: 'Remarks mein likhein',
    copyUpi: 'UPI ID copy karein, phir paise bhejein',
    copyNumber: 'Number copy karein, phir paise bhejein',
    pasteUpi: 'Copy hua. UPI app kholein, “To UPI ID” chunein aur paste karein.',
    pasteNumber: 'Copy hua. Bank app mein naye payee ki jagah paste karein.',
    qr: 'Ya phone se scan karein',
    different: 'Doosra naam dikh raha hai',
    dont: 'Toh is UPI ID par paise mat bhejein',
    dontNote: 'App mein jo naam dikhe, likhein. Aap seller ke bank account mein paise bhejenge, aur INRP2P is UPI ID ko check karega.',
    shown: 'App mein dikha naam',
    bankInstead: 'Bank account mein bhejunga',
    back: 'Wapas',
    large: 'Kai bank naye insaan ko pehli baar thoda hi amount bhejne dete hain, aksar din mein ₹50,000 tak. Shuru karne se pehle apni limit dekh lein.',
    paid: 'Paise bhej diye? UTR yahan likhein',
    utr: '{rail} ka number (UTR)',
    digits: '12 digit, UPI app ki receipt par',
    letters: '16 se 22 letters aur digits',
    where: '12 digit, bank app mein payment ki details mein',
    otherRail: 'Yeh {rail} ka number lagta hai. Upar {rail} chunein.',
    notYet: 'Yeh abhi {rail} ka poora number nahi hai.',
    from: 'Maine isse bheje',
    addFrom: 'Sirf aapke apne naam ka account gina jaata hai, aur abhi koi likha nahi hai.',
    addFromKey: 'Woh account jodein jisse paise bhejenge',
    go: '{name} ko paise bhej diye',
    goBank: '{inr} bhej diye',
    say: 'Mere app mein yahi naam tha, aur paise mere apne account se gaye.',
    sayBank: 'Ek hi baar mein, apne hi account se.',
    photo: 'Receipt ki photo jodein',
    photoRemove: 'Photo hataayein',
    photoFailed: 'Aapka payment parchi par hai. Photo nahi gayi, use chat mein bhej dein.',
    preparing: 'Bhai likh raha hai ki paise kahan bhejne hain. Ek pal.',
  },
  paid: {
    title: 'Paise bheje, parchi par likh liya',
    to: 'aapke {usdt} USDT ke liye',
    you: 'Aapne {rail} se paise bheje',
    looks: 'Seller apna bank dekh raha hai',
    tears: '{usdt} USDT {to} mein aayenge',
    noAnswer: 'jawab nahi aaya? toh INRP2P khud check karega',
    late: 'INRP2P seller se pooch raha hai',
    lateNote: '{rail} mein aaj zyada time lag raha hai',
    stays: 'Yeh parchi ab cancel nahi ho sakti',
    staysNote: 'Faisla hone tak {usdt} USDT aapke liye lock hain.',
  },
  coming: {
    title: 'Aapke USDT aa rahe hain',
    to: '{to} mein',
    saw: 'Seller ko aapke rupaye mil gaye',
    sends: 'Bhai {usdt} USDT bhej raha hai',
    sendsNote: 'TRON par kareeb ek minute lagta hai',
  },
  back: {
    title: 'Aapke USDT laut rahe hain',
    done: 'Aapke USDT laut aaye',
    to: 'aapke wallet mein, poore ke poore',
    late: 'Buyer ne time par paise nahi bheje',
    unpaid: 'Buyer ke rupaye nahi aaye',
    goes: '{usdt} USDT aapke paas laut rahe hain',
    went: '{usdt} USDT phir aapke wallet mein hain',
    rest: 'Kuch karna nahi hai',
    restNote: 'Aapka kuch bhi koi nahi rakhta.',
  },
  closed: {
    title: 'Yeh parchi band hai',
    notSent: 'USDT time par nahi aaye, isliye price chhod diya gaya.',
    notSentNote: 'Late bheje the? Woh khoye nahi hain, INRP2P unhe wapas bhejega.',
    notLocked: 'Seller ne time par USDT lock nahi kiye.',
    notLockedNote: 'Aapka kuch nahi gaya. Ab iske liye kisi ko paise mat bhejein.',
    late: 'Paise bhejne ka time nikal gaya.',
    lateNote: 'Ab mat bhejein. Pehle hi bhej diye? Bhai ko batayein, woh INRP2P ke kisi insaan ko bulayega.',
    unpaid: 'Rupaye seller tak nahi pahunche.',
    unpaidNote: 'Dobara mat bhejein. Bank se paise kat gaye hon, toh yahin chat mein INRP2P ko statement bhejein.',
    other: 'Yeh deal nahi hui.',
    otherNote: 'Kuch galat lage toh Bhai se poochein: woh INRP2P ke kisi insaan ko bulayega.',
  },
  held: {
    title: 'Check ke liye ruka hai',
    note: 'Kuch nahi khoya',
    noteBody: 'INRP2P kuch dekh raha hai. Deal yahin se aage badhegi.',
    notYours: 'Rupaye aise account se aaye jo aapke naam ka nahi hai. Woh usi account mein lautenge, aur INRP2P aapko chat mein likhega.',
    needs: 'deal mein {usdt} USDT chahiye',
    chat: 'INRP2P aapko yahin chat mein likhega.',
    dont: 'Abhi paise mat bhejein',
    dontNote: 'Pehle hi bhej diye? Unka UTR chat mein likhein, INRP2P unhe dhoondhega.',
  },
  more: {
    title: 'Is deal ki saari baatein',
    ref: 'Parchi',
    rate: '1 USDT',
    fee: 'TRON ki fee, isi mein included',
    opened: 'Khuli',
    to: { sell: 'Rupaye yahan', buy: 'USDT yahan' },
    tx: 'TRON par',
    rateBoard: 'Is deal ka rate',
  },
  sms: {
    offer: 'Bhai ko bank ka SMS padhne dein',
    offerNote: 'Paise aane se pehle shuru karein. Android pehle aapse poochta hai, phir Bhai amount aur bhejne wale ko milata hai.',
    wait: 'SMS ka intezaar karo',
    again: 'Doosra SMS padho',
    match: 'Aapke bank ka SMS: {inr} aaye',
    differs: 'Aapka bank {inr} kehta hai, {expected} nahi. Parchi mat phaadein.',
    notThis: 'Yeh SMS in paison ka nahi hai.',
    from: 'Kisse',
    account: 'Account',
    same: 'wahi jo parchi par hai',
    notSame: 'woh nahi jo parchi par hai',
    care: 'Ise tabhi maanein jab bank ke naam se aaya ho, jaise HDFCBK, kisi phone number se nahi.',
    unasked: 'Bhai is SMS ki guarantee nahi de sakta',
    unaskedNote: 'Yeh us intezaar se nahi aaya jo aapne yahan shuru kiya tha. Phaadne se pehle bank app dekhein.',
  },
  chat: {
    title: { sell: 'Buyer se chat', buy: 'Seller se chat' },
    write: { sell: 'Buyer ko likhein', buy: 'Seller ko likhein' },
    attach: 'Receipt ya photo jodein',
    remove: 'File hataayein',
    rule: 'OTP ya PIN kisi ko na batayein.',
    them: { sell: 'Buyer', buy: 'Seller' },
    inrp2p: 'INRP2P',
    you: 'Aap',
    joined: 'INRP2P ka ek insaan yahan hai',
    called: 'INRP2P ka ek insaan aa raha hai',
    youCalled: 'Aapne INRP2P ko bulaya',
    theyCalled: { sell: 'Buyer ne INRP2P ko bulaya', buy: 'Seller ne INRP2P ko bulaya' },
    receipt: 'Payment ki receipt',
    picture: 'Photo paisa nahi hoti. Apne bank app mein dekhein.',
    closed: 'Deal ek hafte se zyada pehle band hui. Chat waisi hi rakhi hai.',
    fresh: '{n} naye',
    file: '{name} kholein',
  },
  bhai: {
    send: { led: '{usdt} USDT BHEJEIN', line: 'Parchi par likhe address par. Aate hi main khud dekh lunga.' },
    wait: { led: 'ABHI MAT BHEJEIN', line: 'Pehle seller USDT lock karta hai. Lock hote hi batata hoon.' },
    locked: {
      sell: { led: '{usdt} USDT LOCK', line: 'Ab buyer paise bhejega. Rupaye bank mein aane tak parchi mat phaadiye.' },
      buy: { led: '{usdt} USDT LOCK', line: 'Yeh aapke intezaar mein hain. Apne account se seller ko paise bhejiye.' },
    },
    filed: {
      sell: { led: 'BANK DEKHIYE', line: 'Woh kehte hain, paise bhej diye. Screenshot nahi, apna bank app dekhiye.' },
      buy: { led: 'UTR MIL GAYA', line: 'Seller ab apna bank dekh raha hai. USDT aapke liye lock hain.' },
    },
    review: { led: 'INRP2P CHECK MEIN', line: 'Faisla hone tak USDT lock hain. Jo kaam aaye, yahan likhiye.' },
    done: {
      sell: { led: 'DEAL DONE', line: 'Rupaye aapke paas, USDT buyer ke paas. Aapke saath kaam karke achha laga.' },
      buy: { led: 'DEAL DONE', line: 'USDT aapke wallet mein hain. Aapke saath kaam karke achha laga.' },
    },
    back: { led: 'USDT WAPAS', line: 'Unhone paise nahi bheje, isliye USDT aapke wallet mein laut rahe hain.' },
    closed: { led: 'PARCHI BAND', line: 'Yeh deal nahi hui. Jab kahein, nayi parchi likhte hain.' },
    leaves: {
      them: { led: 'YAHIN RAHIYE', line: 'Woh INRP2P se bahar jaana chahte hain. Wahan aapke paise koi nahi sambhalta.' },
      you: { led: 'YAHIN RAHIYE', line: 'Baat isi chat mein rakhiye. INRP2P se bahar aapke paise koi nahi sambhalta.' },
    },
    cancels: {
      them: { led: 'RUKIYE', line: 'Woh cancel karna chahte hain. Paise ja chuke hon toh mana kijiye aur mujhse poochiye.' },
      you: { led: 'PAISE BHEJ DIYE?', line: 'Toh cancel mat kijiye. USDT lock rahenge, aur main INRP2P ke kisi insaan ko bulata hoon.' },
    },
  },
};

export const DEAL_WORDS: Record<Lang, DealWords> = { en, hi, hg };
