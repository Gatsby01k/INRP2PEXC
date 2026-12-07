/**
 * The partner page's words: `inrp2p.com/partners` (ADR 0052) — what an OTC desk's owner, a liquidity provider or a
 * payment business is sent to. It does not sell them a trader's sign-up: it says what INRP2P is between two businesses,
 * what is ready today, what it does not do, and takes a request the founder answers himself.
 *
 * The same rules as the rest of the public site hold, and the same copy guard reads every string
 * (`site-copy.unit.test.ts`): no regulatory claim, no invented figure, no promised speed or volume. The only figure is
 * INRP2P's fee, named `{fee}` and filled in where the words are drawn. A partner's own volume is a number they type.
 */

export const PARTNER_KINDS = ['otc', 'lp', 'psp'] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];
export const PARTNER_SIDES = ['usdt', 'inr', 'both'] as const;
export type PartnerSide = (typeof PARTNER_SIDES)[number];
export const PARTNER_RAILS = ['imps', 'neft', 'rtgs', 'upi'] as const;
export type PartnerRail = (typeof PARTNER_RAILS)[number];
export const PARTNER_ACCOUNTS = ['company', 'person'] as const;
export type PartnerAccount = (typeof PARTNER_ACCOUNTS)[number];

export interface PartnersPageCopy {
  readonly meta: { readonly title: string; readonly description: string; readonly ogTitle: string };
  readonly masthead: { readonly tag: string; readonly traders: string; readonly cta: string; readonly nav: readonly { readonly label: string; readonly anchor: string }[] };
  readonly hero: {
    readonly eyebrow: string;
    readonly title: { readonly lead: string; readonly accent: string };
    readonly lede: string;
    readonly cta: string;
    readonly ceo: string;
    readonly assurances: readonly string[];
  };
  readonly request: {
    readonly plate: string;
    readonly title: string;
    readonly lede: string;
    readonly who: { readonly label: string; readonly options: Record<PartnerKind, string> };
    readonly bring: { readonly label: string; readonly options: Record<PartnerSide, string> };
    readonly volume: { readonly label: string; readonly placeholder: string; readonly unit: string };
    readonly rails: { readonly label: string; readonly options: Record<PartnerRail, string> };
    readonly account: { readonly label: string; readonly options: Record<PartnerAccount, string> };
    readonly send: string;
    readonly copy: string;
    readonly copied: string;
    readonly missing: string;
    readonly note: string;
    /** The request as it is written out for the founder: one line an answer. */
    readonly message: { readonly head: string; readonly who: string; readonly bring: string; readonly volume: string; readonly rails: string; readonly account: string; readonly ref: string };
  };
  readonly who: { readonly eyebrow: string; readonly heading: string; readonly lede: string; readonly kinds: readonly { readonly key: PartnerKind; readonly title: string; readonly body: string; readonly points: readonly string[] }[] };
  readonly how: { readonly eyebrow: string; readonly heading: string; readonly lede: string; readonly steps: readonly { readonly title: string; readonly body: string }[] };
  readonly ready: {
    readonly eyebrow: string;
    readonly heading: string;
    readonly lede: string;
    readonly today: { readonly title: string; readonly items: readonly string[] };
    readonly never: { readonly title: string; readonly items: readonly string[] };
  };
  readonly faq: { readonly eyebrow: string; readonly heading: string; readonly items: readonly { readonly question: string; readonly answer: string }[] };
  readonly closing: { readonly title: string; readonly body: string; readonly cta: string };
  readonly footer: { readonly traders: string; readonly tradersLink: string };
}

export const PARTNERS_PAGE: PartnersPageCopy = {
  meta: {
    title: 'INR and USDT settlement for OTC desks and payment businesses | INRP2P',
    description:
      'INRP2P stands between two businesses that settle rupees against USDT: the USDT is locked in escrow before a rupee moves, rupees go bank to bank, and every deal leaves a record. Send a request to the founder.',
    ogTitle: 'Settle INR and USDT with the USDT in escrow.',
  },
  masthead: {
    tag: 'for partners',
    traders: 'For traders',
    cta: 'Write your request',
    nav: [
      { label: 'Who it is for', anchor: 'who' },
      { label: 'How it settles', anchor: 'how' },
      { label: 'Ready today', anchor: 'ready' },
      { label: 'Questions', anchor: 'questions' },
    ],
  },
  hero: {
    eyebrow: 'For OTC desks, liquidity providers and payment businesses',
    title: { lead: 'Settle INR and USDT', accent: 'with the USDT in escrow.' },
    lede: 'INRP2P stands between your business and its counterparty. The USDT is locked before a rupee moves, the rupees go bank to bank from the payer’s own account, and every deal leaves a record you can show your bank.',
    cta: 'Write your request',
    ceo: 'Message the CEO on Telegram',
    assurances: ['No sign-up to ask', 'The founder answers', 'Rupees never pass through INRP2P'],
  },
  request: {
    plate: 'Partner request',
    title: 'Tell us what you settle',
    lede: 'Five answers. Telegram opens with your request written out, to the founder.',
    who: { label: 'You are', options: { otc: 'An OTC desk', lp: 'A liquidity provider', psp: 'A payment business' } },
    bring: { label: 'You bring', options: { usdt: 'USDT', inr: 'Rupees', both: 'Both sides' } },
    volume: { label: 'A month, about', placeholder: 'Your own estimate', unit: 'USDT' },
    rails: { label: 'Rupees move by', options: { imps: 'IMPS', neft: 'NEFT', rtgs: 'RTGS', upi: 'UPI' } },
    account: { label: 'From an account of', options: { company: 'A company', person: 'A person' } },
    send: 'Send on Telegram',
    copy: 'Copy the request',
    copied: 'Copied',
    missing: 'Say who you are, what you bring and about how much.',
    note: 'Nothing reaches INRP2P until you press send in Telegram. INRP2P never asks for money to start a conversation.',
    message: { head: 'Partner request · INRP2P', who: 'We are', bring: 'We bring', volume: 'A month, about', rails: 'Rupees by', account: 'From an account of', ref: 'Ref' },
  },
  who: {
    eyebrow: 'Who it is for',
    heading: 'Three kinds of business, one escrow between them.',
    lede: 'Each deals under its own name, at its own price. INRP2P is the middle that neither side has to trust the other for.',
    kinds: [
      {
        key: 'otc',
        title: 'An OTC desk',
        body: 'Put the desk online without building an exchange. Your clients deal with your desk, under your name, and stay yours.',
        points: ['A page at your own address', 'A link per deal, for a client you already have', 'A team with roles: who quotes, who confirms'],
      },
      {
        key: 'lp',
        title: 'A liquidity provider',
        body: 'Stand in the book with your USDT or your rupees and take the requests that fit your size, at a price that follows the market at your margin.',
        points: ['The USDT is locked before you pay or are paid', 'Paid only from the payer’s own bank account', 'Your limit grows with every deal you complete'],
      },
      {
        key: 'psp',
        title: 'A payment business',
        body: 'Convert your own treasury between rupees and USDT with a named counterparty, deal by deal, from your company’s own account.',
        points: ['One counterparty per deal, named in its record', 'IMPS, NEFT or RTGS from a company account', 'A record for every deal, for your books and your bank'],
      },
    ],
  },
  how: {
    eyebrow: 'How it settles',
    heading: 'The USDT waits. The rupees move. Then it releases.',
    lede: 'The same four steps for a small deal and a large one.',
    steps: [
      { title: 'A size and a price', body: 'A request names the amount and the direction. A price is held for it for a set time: accept it, or let it lapse.' },
      { title: 'The USDT is locked', body: 'The seller sends the USDT to an escrow address made for that one deal, on TRON. Nothing moves further until the rupees do.' },
      { title: 'Rupees go bank to bank', body: 'The buyer pays the seller’s account directly, from an account in the buyer’s own name. INRP2P never holds the rupees.' },
      { title: 'Release, and a record', body: 'The seller confirms the rupees and the escrow releases the USDT. Both sides keep the deal’s record: amounts, accounts, times and the transaction.' },
    ],
  },
  ready: {
    eyebrow: 'Ready today',
    heading: 'What you can use this week, and what INRP2P will not do.',
    lede: 'Nothing here waits for a roadmap. And the limits are part of the offer.',
    today: {
      title: 'Working now',
      items: [
        'A desk page at your own address',
        'A link per deal, for your own clients',
        'Prices that follow the market at your margin',
        'A team with roles and Telegram alerts on every step',
        'An escrow address per deal, on TRON',
        'A record and a receipt for every deal',
      ],
    },
    never: {
      title: 'Not what INRP2P does',
      items: [
        'It does not hold rupees. They move between the two parties’ own bank accounts.',
        'It does not take payments from third parties. The payer is always the holder of the account that pays.',
        'It does not promise volume. A new partner starts with small deals and grows with each one completed.',
      ],
    },
  },
  faq: {
    eyebrow: 'Questions',
    heading: 'What a partner asks first.',
    items: [
      {
        question: 'Is this a sign-up?',
        answer: 'No. You send a request, the founder reads it and answers on Telegram. If it fits, you get a proposal for a first small deal and how it would grow from there.',
      },
      {
        question: 'What does it cost?',
        answer: 'INRP2P takes {fee} of a deal on your own exchange. Terms for a partner with steady volume are agreed in the conversation and written down before the first deal.',
      },
      {
        question: 'Who holds the USDT?',
        answer: 'An escrow address made for that one deal, on TRON. Only INRP2P can move it, and only where the deal says: to the buyer once the seller confirms the rupees, or back where it came from.',
      },
      {
        question: 'Can our clients pay INRP2P instead of us?',
        answer: 'No. INRP2P is not in the path of the rupees. Your client pays your account, or you pay theirs, and the payer is always the holder of the account that pays.',
      },
      {
        question: 'We process payments for merchants. Does it fit?',
        answer: 'For your own treasury, yes: your company converts between rupees and USDT with a named counterparty, from your company’s own account. For passing your merchants’ customers’ payments through, no.',
      },
      {
        question: 'How do we start?',
        answer: 'With one small deal between your account and a reviewed counterparty. You see the escrow, the timing and the record before you decide anything larger.',
      },
    ],
  },
  closing: { title: 'Tell us what you settle.', body: 'One message. The founder reads it and answers.', cta: 'Write your request' },
  footer: { traders: 'Trading on your own account?', tradersLink: 'Open your exchange' },
};
