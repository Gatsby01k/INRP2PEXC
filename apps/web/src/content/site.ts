/**
 * The public site's words, in one place.
 *
 * Everything the guides, the masthead and the footer say is defined here rather than scattered through components, for
 * three reasons: the sitemap is generated from the same list that renders the pages, so a route cannot exist without
 * being listed or be listed without existing; the copy guard
 * (`apps/web/test/site-copy.unit.test.ts`) reads this file and fails on a regulatory claim or an invented
 * figure (D-07, PRODUCT §7.4); and a marketing sentence that needs changing is changed where it was written,
 * not in six components. The home page speaks three languages and has its words beside this file, in
 * `window/home.ts` (DECISIONS D-47); the guard reads them too.
 *
 * The rule the copy is written under is narrow and absolute: **nothing here may be a number we made up, and
 * nothing here may be a claim about our regulatory standing.** No volumes, no rates, no settlement times, no
 * customer counts, no reviews, no "licensed", "registered", "regulated" or "compliant". Until counsel confirms
 * otherwise (D-07), the public site describes how the product works and nothing else. Describing a mechanism is
 * not a promise about speed: "each trade gets its own deposit address" is a fact about the software; "funds in
 * minutes" is a claim about the world, and the world includes banks.
 */

import type { Direction } from '@inrp2p/kernel';

export interface SiteSection {
  readonly heading: string;
  readonly body: readonly string[];
}

/** A question a page answers. */
export interface SiteQuestion {
  readonly question: string;
  readonly answer: string;
}

/**
 * A page's words with the market's figures in them, said while there is a reading (`server/live-page.ts`): what somebody
 * who searched for today's rate came for, in the title, the first line and the first answer. Each is a list, the fullest
 * first, and the first whose every name is known is the one said; when none is, the page's own words stand.
 *
 * A figure is never typed here, only named, and `server/rate-figures.ts` says what each name is. The title and the
 * description name whole rupees: a search engine shows them for days after it read them, and whole rupees are still true
 * by then. The page itself names the paisa, with its day.
 */
export interface LiveWords {
  readonly title: readonly string[];
  readonly description: readonly string[];
  readonly lede: readonly string[];
  /** One the page already answers without a figure takes that answer's place; any other goes before them. */
  readonly faq: readonly { readonly question: string; readonly answer: readonly string[] }[];
}

export interface SitePage {
  /** The path as served, and as written into the sitemap. */
  readonly path: string;
  /** `<title>`, which is also what a search result shows. */
  readonly title: string;
  readonly description: string;
  readonly h1: string;
  readonly lede: string;
  readonly sections: readonly SiteSection[];
  /** Relative importance for the sitemap; the home page leads. */
  readonly priority: number;
  /** What the guide's robot says on its visor, in its LEDs. */
  readonly led?: string;
  /**
   * On the rate pages people search for: the direction whose market rate the guide prints into its HTML — in its first
   * screen and as a table of common amounts — and shows live beside the robot.
   */
  readonly rate?: Direction;
  /**
   * A page somebody opens for today's rate rather than for how to sell: it also prints what the dollar's rate, which most
   * converters show, leaves out, and the rate of the last days.
   */
  readonly today?: true;
  /** The page's words with the market's figures in them. */
  readonly live?: LiveWords;
  /** Who the guide is for: a client (the default — buy, sell, a firm price) or a trader (open an exchange). */
  readonly audience?: 'client' | 'trader';
  /**
   * The USDT premium page: USDT on India's P2P market and on its exchanges against the dollar, live in its first screen
   * and day by day after it, with the days as a CSV anyone may cite (`/usdt-premium-india.csv`).
   */
  readonly premium?: true;
  /**
   * The language a guide is written in, when it is not English: `hi-Latn` is Hinglish — Hindi in the Latin letters
   * people in India search with ("USDT kaise beche"). Marked on the guide's own content and in its structured data.
   */
  readonly lang?: 'hi-Latn';
  /** The questions people search with before this deal, answered in the product's terms; marked up as an FAQ. */
  readonly faq?: readonly SiteQuestion[];
  /**
   * A page about SuperCricket (ADR 0051): its first action is to play, the next prize day is printed under its lede from
   * the prize list, and its structured data names the game.
   */
  readonly game?: true;
  /**
   * The page about INRP2P itself (DECISIONS D-50). It is not a guide: the foot of every page names it beside safety, and a
   * search engine is told that the page is about the site's own organization.
   */
  readonly about?: true;
  /** The page this one is under, for its breadcrumb: a match's page is under the game's. */
  readonly parent?: { readonly path: string; readonly name: string };
  /**
   * The guides a reader of this one goes to next, chosen by hand, in the order they are offered: shown at the page's end,
   * each with its heading and lede. Four, not all of them: every page already links every guide from the footer, and a
   * block that printed every guide's lede on every guide made the same few hundred words the larger part of each page —
   * a search engine reads such pages as one page many times over (Search Console: "crawled, not indexed").
   */
  readonly related?: readonly string[];
}

/** The product's own name, used in copy and in the structured data. Never abbreviated into a claim. */
export const SITE_NAME = 'INRP2P Exchange';

/** The one-line positioning from PRODUCT §7.4. Positioning, not measurement: no figure appears in it. */
export const TAGLINE = 'Firm rates. Escrow on every deal. Rupees bank to bank.';

/**
 * What the buttons do. There is no public request form in V1 — a trade needs a client the desk has onboarded,
 * with a bank account or wallet registered in advance — so every action leads to the client app's own screen,
 * and a person without an account is told plainly how to get one rather than shown a form that cannot work.
 */
export interface SiteAction {
  readonly label: string;
  readonly kind: 'primary' | 'secondary';
  /** A path on the client app's origin; the layout resolves the origin at request time. */
  readonly appPath: string;
}

export const ACTIONS: readonly SiteAction[] = [
  { label: 'Sell USDT', kind: 'primary', appPath: '/exchange?direction=sell' },
  { label: 'Buy USDT', kind: 'primary', appPath: '/exchange?direction=buy' },
  { label: 'Get a firm price', kind: 'secondary', appPath: '/exchange' },
];

/** What INRP2P does, in one line: printed over the keys on every guide's slip. */
export const OFFER = 'P2P and OTC, with escrow on every deal';

/**
 * The way in for someone who is not a client yet (D-17): they open their own account in the workspace, with the same
 * email code a client signs in with — so the way in is the workspace gateway, offered wherever the question comes up.
 */
export const ONBOARDING = {
  label: 'Open an account',
  /** The workspace gateway: sign in, or open an account with the same email code. */
  appPath: '/sign-in',
  /** What an SEO page says under its actions, before the link. */
  requirement: 'Trading needs an account with your bank account and wallet added once. You open it yourself, with your email.',
} as const;

/**
 * Where the app is (ADR 0035): the Android file on this site, signed with INRP2P's key; the short address every mention
 * of the app gives (the QR code, an advert), which the proxy sends to the home page's app section; and that section.
 */
export const APP_PATHS = { apk: '/download/inrp2p.apk', short: '/app', section: '/#app' } as const;

/**
 * The app (ADR 0035): INRP2P on a phone's home screen. On Android it is a download from this site; on an iPhone it is
 * the workspace added to the home screen from Safari, in the steps named here. It has its part of the home page, a banner
 * on a phone's screen on every public page, and its name in the masthead.
 */
export const APP_GET = {
  nav: 'App',
  ios: {
    title: 'INRP2P on your iPhone',
    steps: ['Open INRP2P in Safari', 'Tap Share at the bottom of the screen', 'Tap Add to Home Screen'],
    open: 'Open in Safari',
    close: 'Close',
  },
  banner: { title: 'INRP2P app', body: 'Your deals, one tap away', get: 'Get', close: 'Not now' },
} as const;

/**
 * The trader programme's terms: the only figures the public site states, each taken from where it is decided. The fee is
 * the fee policy's own-deal basis points (`fee_policy.own_deal_bps` — 1% since migration 0060, the owner's decision of
 * 2026-11-30; a change of it is two people's decision, or the owner's in a migration, and this constant moves with it —
 * the copy guard holds the two together). The margin band is the owner's
 * (2026-11-21): the margin over the market that traders in India commonly work at, and the band the earnings example on
 * the trader page lets a trader pick from.
 *
 * Copy never writes these figures out. It names them — `{margin}`, `{fee}` — and `withTerms` fills them in where the
 * words are drawn, so the copy guard still reads every sentence for a figure somebody typed.
 */
export const TRADER_TERMS = {
  /** INRP2P's fee on a deal a trader's own exchange fills itself, in basis points of the deal's USDT. */
  feeBps: 100,
  /** The margin band, in whole per cent of the deal: low, the one an example starts from, high. */
  margin: { low: 5, typical: 6, high: 7 },
} as const;

/** The fee as a person reads it: `1%`. */
export const feeText = (): string => `${TRADER_TERMS.feeBps / 100}%`;

/**
 * The margin band as a person reads it: `5–7%`. A word joiner (U+2060, drawn as nothing) holds each side of the dash, so a
 * line never ends on `5–` with `7%` on the next — a browser breaks after an en dash wherever it likes.
 */
export const marginText = (): string => `${TRADER_TERMS.margin.low}\u2060–\u2060${TRADER_TERMS.margin.high}%`;

/** A sentence as it is laid out: with the programme's terms filled in, and an amount never parted from its USDT by a line's end. */
export const withTerms = (text: string): string => text.replaceAll('{margin}', marginText()).replaceAll('{fee}', feeText()).replace(/(\d) USDT\b/g, '$1\u00a0USDT');

/**
 * The same sentence for what is read as data rather than laid out — titles, descriptions, structured data, `llms.txt`:
 * without the word joiners and the unbreakable spaces, which only matter where a line can wrap.
 */
export const plainTerms = (text: string): string => withTerms(text).replaceAll('\u2060', '').replaceAll('\u00a0', ' ');

/**
 * A trader's own exchange on INRP2P (ADR 0020): the desk programme, told on the trader page to the traders who would run
 * one, and told with money first: what a trader earns (the margin is theirs, INRP2P's fee is the policy's), an example
 * they set themselves at the market's own rate, then the exchange itself — the page, deal links, prices, the team,
 * Telegram alerts — every one something the workspace does today. The page's other words are in `traders.ts`.
 */
export const OWN_DESK_FEATURES = ['page', 'link', 'prices', 'team', 'alerts'] as const;
export type OwnDeskFeature = (typeof OWN_DESK_FEATURES)[number];

export interface OwnDeskCopy {
  readonly nav: string;
  /** Beside the masthead's link to the trader page, in a chip: the margin, as a hook. */
  readonly navTag: string;
  /** One sentence, its margin drawn large. `{margin}` is the band. */
  readonly headline: { readonly lead: string; readonly figure: string; readonly tail: string };
  /** The example a trader sets: their USDT, how often it turns over, their margin — and what they keep. */
  readonly earnings: {
    readonly title: string;
    readonly live: string;
    readonly liquidity: string;
    /** Example amounts of USDT, as a trader would hold them. Figures of the example, not of anybody's business. */
    readonly amounts: readonly number[];
    readonly turns: string;
    readonly turnOptions: readonly { readonly label: string; readonly perMonth: number }[];
    readonly margin: string;
    readonly result: string;
    readonly inUsdt: string;
    readonly turnover: string;
    readonly yours: string;
    readonly ours: string;
    readonly note: string;
  };
  readonly features: readonly { readonly key: OwnDeskFeature; readonly title: string; readonly body: string }[];
  readonly mock: {
    readonly deskName: string;
    readonly handle: string;
    readonly sell: string;
    readonly buy: string;
    readonly market: string;
    readonly ask: string;
    readonly chat: string;
    readonly linkTitle: string;
    readonly linkMeta: string;
    readonly held: string;
    readonly take: string;
    readonly youBuy: string;
    readonly youSell: string;
    readonly holdFor: string;
    readonly holds: readonly string[];
    readonly team: readonly { readonly name: string; readonly role: string }[];
    readonly alerts: readonly { readonly title: string; readonly body: string }[];
  };
  readonly cta: { readonly label: string; readonly signedIn: string };
}

export const OWN_DESK: OwnDeskCopy = {
  nav: 'For traders',
  navTag: '{margin}',
  headline: { lead: 'Earn', figure: '{margin}', tail: 'on every USDT you sell.' },
  earnings: {
    title: 'What your USDT earns',
    live: 'At today’s market rate',
    liquidity: 'Your USDT',
    amounts: [5_000, 10_000, 25_000, 100_000],
    turns: 'It turns over',
    turnOptions: [
      { label: 'Once a week', perMonth: 4 },
      { label: 'Twice a week', perMonth: 8 },
      { label: 'Every day', perMonth: 30 },
    ],
    margin: 'Your margin',
    result: 'You keep, a month',
    inUsdt: 'USDT a month',
    turnover: 'on a month’s deals of',
    yours: 'Yours',
    ours: 'INRP2P',
    note: 'An example at your figures. Your margin is the price you set over the market.',
  },
  features: [
    {
      key: 'page',
      title: 'Your page, at your own address.',
      body: 'Clients open your page, see your rates and ask for a firm price under your name. Every client who comes through it is yours.',
    },
    {
      key: 'link',
      title: 'A deal link for one client.',
      body: 'Price a deal for one client and send it on WhatsApp or Telegram. They open it, sign in with their email and take it while the price holds.',
    },
    {
      key: 'prices',
      title: 'Prices you control.',
      body: 'Follow the market or set your own rate, your smallest and largest deal, and how long a price holds. It switches itself off when its time runs out.',
    },
    {
      key: 'team',
      title: 'A team, with roles.',
      body: 'Invite operators to work deals and administrators to run the desk. Every step is recorded against the person who took it.',
    },
    {
      key: 'alerts',
      title: 'Alerts where you already are.',
      body: 'A new deal, your move, a client who has paid: Telegram tells you, and reminds you before a step runs out of time.',
    },
  ],
  mock: {
    deskName: 'Your desk',
    handle: 'your-desk',
    sell: 'Sell USDT',
    buy: 'Buy USDT',
    market: 'At market',
    ask: 'Get a firm price',
    chat: 'Here is your deal — the price holds while you sign in.',
    linkTitle: 'A deal from Your desk',
    linkMeta: 'USDT at',
    held: 'Price held',
    take: 'Take this deal',
    youBuy: 'You buy USDT',
    youSell: 'You sell USDT',
    holdFor: 'Hold for',
    holds: ['Half a day', 'A day', 'A week'],
    team: [
      { name: 'Meera', role: 'Administrator' },
      { name: 'Ravi', role: 'Operator' },
      { name: 'Asha', role: 'Operator' },
    ],
    alerts: [
      { title: 'New deal on your desk', body: 'A client asked for a firm price.' },
      { title: 'Your move', body: 'Send the rupees before the step runs out.' },
      { title: 'Client has paid', body: 'Check your bank, then confirm.' },
    ],
  },
  cta: {
    label: 'Open your exchange',
    signedIn: 'Already approved? Go to your desk',
  },
};

/**
 * The second door, for a trader or broker: an exchange of their own on INRP2P. It is the client app's trader entry,
 * where an email and a code start the application; INRP2P reviews every trader before a first deal, and the exchange
 * opens once it approves them. One name for the whole way — "Open your exchange" — wherever it is offered.
 */
export const TRADER_ENTRY = {
  label: 'Open your exchange',
  appPath: '/become-a-trader',
} as const;

/**
 * The footer's links, by what they are for. Every one leads somewhere that exists: a page, a section of the home
 * page, the client app, or an address that is configured. Nothing is linked that has not been written — there
 * is no privacy notice, no terms and no operating entity to name until they exist, so none is linked or named.
 */
export const FOOTER = {
  groups: { product: 'Product', pages: 'Guides', security: 'Safety', follow: 'Follow INRP2P', contact: 'Contact' },
  links: {
    request: 'Get a firm price',
    signIn: 'Client sign in',
    trader: TRADER_ENTRY.label,
    flow: 'How it works',
    ownDesk: OWN_DESK.nav,
    about: 'Who runs INRP2P',
    why: 'Escrow and disputes',
    rate: 'USDT/INR rate now',
    otc: 'OTC desk',
    partners: 'For OTC desks and partners',
    faq: 'Questions',
    app: 'Get the app',
    securityReport: 'Report a security issue',
    onboarding: ONBOARDING.label,
    deskContact: 'Contact the desk',
  },
  /** The one risk that is the visitor's to manage and cannot be undone: where USDT is sent. */
  risk: 'A USDT transfer on TRON cannot be recalled once it is final. Send USDT only to the escrow address shown on your deal.',
  /** Whose names these are. */
  marks: 'USDT is a token issued by Tether; TRON and TRC20 are names of the network it is sent on. Neither is affiliated with INRP2P.',
} as const;

/**
 * INRP2P on Telegram: the two public channels and the CEO's own account. Each is a real public Telegram handle; a
 * handle is a name, not copy, so the copy guard skips it (it is read as `handle`).
 */
export interface TelegramContact {
  readonly handle: string;
  readonly label: string;
  readonly note: string;
}

export const TELEGRAM: {
  readonly channels: readonly TelegramContact[];
  readonly ceo: TelegramContact;
  /** A person's own account: it is on the page about INRP2P and in `llms.txt`, not among the accounts of the exchange. */
  readonly director: TelegramContact;
} = {
  channels: [
    { handle: 'INRP2P_Exchange', label: 'Official channel', note: 'News and updates from INRP2P' },
    { handle: 'INR_P2P_USDT', label: 'Traders and liquidity', note: 'Buy, sell, OTC and liquidity partners' },
  ],
  ceo: { handle: 'INRP2P_CEO', label: 'Message the CEO', note: 'Straight to the person in charge' },
  director: { handle: 'Arjun_INRP2P', label: 'Arjun, the director', note: 'Director of INRP2P, based in Bengaluru' },
};

/** A Telegram handle's public address. */
export const telegramUrl = (handle: string): string => `https://t.me/${handle}`;

/** Where an account of INRP2P's own is: each is drawn with its network's mark. */
export type AccountNetwork = 'telegram' | 'youtube' | 'linkedin';

/** One of INRP2P's own accounts, as every list of them draws it: the network's mark, whose it is, and its name there. */
export interface OwnAccount {
  readonly network: AccountNetwork;
  /** The account's public address, opened in a new tab. */
  readonly url: string;
  /** Whose it is and where, in the link's own words. */
  readonly label: string;
  /** Under the label, worth reading before the click: the name the network shows — an @handle, or a page's name. */
  readonly handle: string;
  readonly note: string;
}

/**
 * INRP2P beyond Telegram: the exchange's YouTube channel, the channel of Bhai — the robot in the middle of every deal —
 * and the company's LinkedIn page. Every address answered before it was linked (2026-12-02). An address and a handle
 * are names, not copy, so the copy guard skips them. `title` names the one block that lists every account, Telegram's
 * and these: the landing's last word and the footer.
 */
export const SOCIAL: { readonly title: string; readonly accounts: readonly OwnAccount[] } = {
  title: 'Follow INRP2P',
  accounts: [
    { network: 'youtube', url: 'https://www.youtube.com/@INRP2P_Exchange', label: 'INRP2P on YouTube', handle: '@INRP2P_Exchange', note: 'The exchange’s own channel' },
    { network: 'youtube', url: 'https://www.youtube.com/@INRP2P_Bhai', label: 'Bhai on YouTube', handle: '@INRP2P_Bhai', note: 'Bhai, the robot in the middle of every deal' },
    { network: 'linkedin', url: 'https://www.linkedin.com/company/inrp2p/', label: 'INRP2P on LinkedIn', handle: 'INRP2P Exchange', note: 'The company page' },
  ],
};

/** A Telegram account, drawn as any other of INRP2P's own. */
export const telegramAccount = (t: TelegramContact): OwnAccount => ({ network: 'telegram', url: telegramUrl(t.handle), label: t.label, handle: `@${t.handle}`, note: t.note });

/** Every account INRP2P runs, in the order the site lists them: Telegram's two channels and the CEO, then the rest. */
export const OWN_ACCOUNTS: readonly OwnAccount[] = [...[...TELEGRAM.channels, TELEGRAM.ceo].map(telegramAccount), ...SOCIAL.accounts];

/**
 * The masthead's way into the product, in the words of the home page's own. It leads to selling and buying itself, not to
 * a form: the app lets a client with a session in at once, and asks one without for a code first. The public host never
 * holds a session, so it cannot tell which.
 */
export const WORKSPACE_ENTRY = { label: 'Sign in', appPath: '/exchange' } as const;

/**
 * The masthead's links: the home page's parts, reached from any page. The guides are in the footer; buying and
 * selling are chosen in one place — the slip on the home page. The desk programme is drawn among these.
 */
export const NAV: readonly { readonly label: string; readonly path: string }[] = [
  { label: 'How it works', path: '/#how-it-works' },
  { label: 'Prices', path: '/#rate' },
  { label: 'OTC', path: '/#otc' },
  { label: APP_GET.nav, path: APP_PATHS.section },
  { label: 'Questions', path: '/#faq' },
];

const HOME: SitePage = {
  path: '/',
  // Our name first, and spelled out as people type it: a search for "inr p2p" is a search for us, or for somebody else.
  title: 'INRP2P: INR P2P exchange to buy & sell USDT in India',
  description:
    'Buy and sell USDT for rupees in India with escrow on every deal. One firm rate for the whole amount, nobody sends first, and rupees bank to bank by UPI, IMPS, NEFT or RTGS.',
  // The slip's own title (`window/home.ts`), held to it by the copy guard.
  h1: 'Sell USDT for rupees',
  lede: TAGLINE,
  // The home page has its own words (`window/home.ts`): the slip, the four lines, the prices, the questions.
  sections: [],
  priority: 1,
};

const USDT_TO_INR: SitePage = {
  path: '/usdt-to-inr',
  title: `USDT to INR rate today — sell USDT with escrow | ${SITE_NAME}`,
  description:
    'Today’s USDT to INR market rate, and one firm rate for your whole amount. Sell USDT for rupees with your USDT in escrow until the rupees reach your bank.',
  h1: 'USDT to INR',
  lede: 'Sell USDT for rupees at one firm rate. Your USDT waits in escrow until the rupees are in your bank.',
  sections: [
    {
      heading: 'How the rate works',
      body: [
        'Name the USDT you sell, or the rupees you need. One firm rate comes back for the whole amount, at the market’s rate, with its expiry on it.',
        'The network fee is its own line on the quote, so you see what you get before you accept. Accept, and the rate is locked into the deal.',
      ],
    },
    {
      heading: 'Why Google shows less',
      body: [
        'Google and most converters show what USDT costs abroad: about a dollar, turned into rupees. In India it usually sells for more, because more people here want to buy USDT than to sell it.',
        'So a converter tells you what a dollar is worth, and this page tells you what buyers in India pay. Sell at the converter’s figure, and the difference stays with whoever bought from you.',
      ],
    },
    {
      heading: 'Why the rate moves through the day',
      body: [
        'The rate on this page comes from India’s own USDT market: Binance P2P, where people trade USDT for rupees by UPI all day.',
        'It moves as buyers and sellers come and go. A rate you saw this morning only tells you where the market was then.',
      ],
    },
    {
      heading: 'When the market moves after you accept',
      body: [
        'Nothing changes for you. The rate was fixed for every USDT in your deal when you said yes, and a move after that only reaches the next deal.',
        'If your quote runs out before you accept, nothing is lost either. Ask again, and the new price is built on the market as it is then.',
      ],
    },
    {
      heading: 'The rupees you receive, to the paisa',
      body: [
        'Your quote shows the rupees you receive to the paisa, the rate per USDT and the bank account they will land in. Check all three before you accept.',
        'The network fee is what TRON charges for this deal’s escrow and its transfers. On a sale it comes out of the USDT you send, so the rupees on your quote are the rupees the trader pays you.',
      ],
    },
    {
      heading: 'Where your USDT waits',
      body: [
        'You send the USDT on TRON (TRC20) to an escrow address made for this deal alone. Only INRP2P can move it, and only where the deal says.',
        'A transfer counts once the chain has made it final, not when it first appears.',
      ],
    },
    {
      heading: 'How the rupees reach you',
      body: [
        'A reviewed trader pays you from their own bank account, by UPI, IMPS, NEFT or RTGS. Rupees from anyone else are refused and sent back.',
        'You check your bank and confirm. Only then is the USDT released to the trader, and the deal gets its receipt.',
      ],
    },
    {
      heading: 'A rate you will not sell below',
      body: [
        'Add your own price to the request: the rate you will not sell below. You are never paid less than it.',
        'While the market sits under it, your request keeps looking for as long as you choose, and you are told when a price meets it. Your USDT stays in your wallet until you accept.',
      ],
    },
  ],
  priority: 0.9,
  related: ['/sell-usdt-in-india', '/usdt-premium-india', '/aaj-ka-usdt-rate', '/p2p-bank-account-freeze'],
  led: 'USDT → ₹',
  rate: 'SELL_USDT',
  today: true,
  live: {
    title: [`USDT to INR today: {rupees} in India, not {dollarRupees} | ${SITE_NAME}`, `USDT to INR today: 1 USDT is {rupees} in India | ${SITE_NAME}`],
    description: [
      '1 USDT sells for about {rupees} on India’s P2P market today. Most converters show the dollar’s {dollarRupees}. See the live rate, the last days and what your amount comes to.',
      '1 USDT sells for about {rupees} on India’s P2P market today. See the live rate, the last days and what your amount comes to, then sell with your USDT in escrow.',
    ],
    lede: [
      'Today, {day}, 1 USDT sells for {rate} in India. Most converters show the dollar’s rate, {dollar}. On {sample} that is {more} less.',
      'Today, {day}, 1 USDT sells for {rate} in India. Sell at one firm rate, with your USDT in escrow until the rupees are in your bank.',
    ],
    faq: [
      {
        question: 'What is the USDT to INR rate today?',
        answer: ['1 USDT sells for {rate} on India’s P2P market ({when}). It moves through the day. Your firm rate comes with your quote, for the whole amount, with the network fee on its own line.'],
      },
      {
        question: 'How much is {sample} in rupees?',
        answer: [
          'About {worth} at India’s rate now. A converter that counts one USDT as one dollar says {dollarWorth}, which is {more} less than buyers here pay.',
          'About {worth} at the market’s rate now. Your quote gives the exact rupees, to the paisa, before you accept.',
        ],
      },
    ],
  },
  faq: [
    {
      question: 'What is the USDT to INR rate today?',
      answer: 'The market’s rate is at the top of this page and moves through the day. Your firm rate comes with your quote, for the whole amount, with the network fee on its own line.',
    },
    {
      question: 'Why is the USDT rate on Google lower?',
      answer: 'It is the price abroad, where one USDT is about a dollar. India usually buys USDT above the dollar, so a buyer here pays more rupees than a converter says.',
    },
    {
      question: 'Where does my USDT go while I wait for the rupees?',
      answer: 'To an escrow address made for your deal alone, on TRON. Only INRP2P can release it, and only after you confirm the rupees are in your bank.',
    },
    {
      question: 'Can I get paid by UPI?',
      answer: 'Yes. Add your UPI ID or bank account once, and the trader pays you from their own account by UPI, IMPS, NEFT or RTGS.',
    },
    {
      question: 'Can my rate change after I accept?',
      answer: 'No. You accept one rate for your whole amount, and the deal keeps it to the end, however the market moves.',
    },
    {
      question: 'Is the network fee paid in TRX?',
      answer: 'No, in USDT. It comes out of the USDT you send and pays for the deal’s own transfers out of its escrow. What your wallet charges to send the USDT is separate.',
    },
  ],
};

const INR_TO_USDT: SitePage = {
  path: '/inr-to-usdt',
  title: `INR to USDT rate today — buy USDT, escrow first | ${SITE_NAME}`,
  description:
    'Today’s INR to USDT market rate, and one firm rate for your whole amount. Buy USDT with rupees, with the USDT locked in escrow before you pay.',
  h1: 'INR to USDT',
  lede: 'Buy USDT with rupees at one firm rate. The USDT is locked in escrow before you pay a single rupee.',
  sections: [
    {
      heading: 'How the rate works',
      body: [
        'Name the USDT you want, or the rupees you will spend. One firm rate comes back for the whole amount, at the market’s rate, with its expiry on it.',
        'The network fee is its own line on the quote. Accept, and the rate is locked into the deal.',
      ],
    },
    {
      heading: 'Why the buying rate is higher',
      body: [
        'At any moment the market has two rates: what buyers bid for a USDT, and what sellers ask for it. When you buy, you meet the sellers’ side.',
        'So the rate on this page, per USDT when you buy, sits above the rate a seller gets. The gap between them is the market’s spread, and it moves through the day like the rates themselves.',
      ],
    },
    {
      heading: 'Your USDT arrives in full',
      body: [
        'Your quote shows the USDT you will receive, the rate per USDT and the wallet it goes to. That amount reaches your wallet whole.',
        'The network fee, what TRON charges for this deal’s escrow and its transfers, has its own line. The rupees you pay cover it along with your USDT, so nothing is taken off on the way.',
      ],
    },
    {
      heading: 'Escrow before you pay',
      body: [
        'A reviewed trader puts the USDT into this deal’s own escrow address first. You are asked to pay only once it is there.',
        'You pay from your own bank account to theirs, by UPI, IMPS, NEFT or RTGS. The rupees never pass through INRP2P.',
      ],
    },
    {
      heading: 'Choosing how to pay',
      body: [
        'Pay by UPI, IMPS, NEFT or RTGS, from your own bank account or your own UPI ID. The deal suggests the way that suits the amount, and each way shows its own time to pay.',
        'A slower way gets more time. Pick it before you start the transfer, then send the exact amount in one payment.',
      ],
    },
    {
      heading: 'Where the USDT goes',
      body: [
        'To the TRON (TRC20) wallet you added to your account, and nowhere else. The trader confirms your rupees and the escrow pays the USDT out.',
        'Adding the wallet once, before your first deal, is deliberate: an address typed in a hurry is the most expensive mistake in this market.',
      ],
    },
    {
      heading: 'A rate you will not pay above',
      body: [
        'Add your own price to the request: the most you will pay for one USDT. You are never charged more.',
        'If the market stays above it, your request waits for as long as you choose, and you hear when a price comes inside your limit. Nothing is committed, and nothing is paid, while it waits.',
      ],
    },
  ],
  priority: 0.9,
  related: ['/buy-usdt-in-india', '/usdt-premium-india', '/usdt-kaise-kharide', '/usdt-p2p-scams'],
  led: '₹ → USDT',
  rate: 'BUY_USDT',
  live: {
    title: [`INR to USDT today: 1 USDT costs {rupees} in India | ${SITE_NAME}`],
    description: ['1 USDT costs about {rupees} on India’s P2P market today. See the live rate and what your rupees buy, then pay only once the USDT is locked in escrow.'],
    lede: ['Today, {day}, 1 USDT costs {rate} in India. Buy at one firm rate: the USDT is locked in escrow before you pay a single rupee.'],
    faq: [
      {
        question: 'What is the INR to USDT rate today?',
        answer: ['1 USDT costs {rate} on India’s P2P market ({when}). It moves through the day. Your firm rate comes with your quote, for the whole amount, with the network fee on its own line.'],
      },
      {
        question: 'How much USDT do I get for {sample}?',
        answer: ['About {worth} at the market’s rate now. Your quote gives the exact USDT before you pay, after the network fee.'],
      },
    ],
  },
  faq: [
    {
      question: 'What is the INR to USDT rate today?',
      answer: 'The market’s rate is at the top of this page and moves through the day. Your firm rate comes with your quote, for the whole amount, with the network fee on its own line.',
    },
    {
      question: 'Do I pay before I get the USDT?',
      answer: 'You pay only after the trader has locked the USDT in your deal’s escrow. Once they confirm your rupees, the escrow sends the USDT to your wallet.',
    },
    {
      question: 'Which wallet can I use?',
      answer: 'Any TRON (TRC20) wallet you control. You add it once, and the USDT goes there and nowhere else.',
    },
    {
      question: 'How much USDT will I get for my rupees?',
      answer: 'Name the rupees you want to spend, and your quote answers in USDT for the whole amount, after the network fee. The table on this page gives a first idea at the market’s rate.',
    },
    {
      question: 'Can I buy USDT with UPI?',
      answer: 'Yes, when the seller takes UPI and the amount fits it. The deal gives you the seller’s UPI ID to copy into your UPI app, and on a computer a code to scan with your phone.',
    },
  ],
};

const SELL_IN_INDIA: SitePage = {
  path: '/sell-usdt-in-india',
  title: `Sell USDT in India safely — P2P with escrow | ${SITE_NAME}`,
  description:
    'Sell USDT in India without sending first to a stranger: one firm rate, your USDT in escrow, and rupees to your own bank from the buyer’s own account.',
  h1: 'Sell USDT in India',
  lede: 'Without sending your USDT to a stranger first.',
  sections: [
    {
      heading: 'The trouble with selling in a chat',
      body: [
        'In a chat someone has to send first, and it is usually you. Then comes a screenshot instead of money, a rate that changed, or silence.',
        'On INRP2P nobody sends on trust. Your USDT waits in an escrow address only INRP2P can release, and only after you confirm the rupees.',
      ],
    },
    {
      heading: 'What you need',
      body: [
        'An account opened with your email, and the bank account or UPI ID you are paid to, added once before your first deal.',
        'Every trader on the other side was reviewed by INRP2P before their first deal.',
      ],
    },
    {
      heading: 'Sending your USDT to the escrow',
      body: [
        'Accept the quote first. Your deal then shows its own escrow address on TRON (TRC20), with a code to scan and the exact amount to send.',
        'Send that amount, on that network, to that address. The deal shows your transfer once TRON sees it, and moves on when it is final.',
        'The deal also shows how long you have to send. Miss it and the deal is cancelled: the price was firm only for that window.',
      ],
    },
    {
      heading: 'Release only on money in your bank',
      body: [
        'When the buyer says they paid, open your bank app and find the credit. Type the sender’s name exactly as your bank shows it.',
        'Then tear the slip across: that is what releases your USDT. A torn slip cannot be undone, so if the money is not there yet, wait.',
        'On the INRP2P app for Android, Bhai can read your bank’s SMS for you. Android asks you first, and Bhai checks the amount and who sent it. The release stays yours.',
      ],
    },
    {
      heading: 'If something goes wrong',
      body: [
        'Every step has a time limit. If the buyer misses theirs, the deal unwinds and your USDT goes back where it came from.',
        'If they say they paid and you see nothing, say so on the deal: the USDT stays in escrow, and INRP2P decides on the bank’s evidence.',
      ],
    },
    {
      heading: 'When the rupees are missing or short',
      body: [
        'Press “Not in my bank yet” and say what your bank shows: nothing, another amount, or something else. The deal stops at once, and your USDT stays locked.',
        'The buyer adds their side, and INRP2P decides from what your bank shows. Paid, and the escrow releases. Not paid, and your USDT comes back to you.',
        'Found the money after all? You can still confirm it, and the deal completes.',
      ],
    },
  ],
  priority: 0.8,
  related: ['/usdt-to-inr', '/p2p-bank-account-freeze', '/usdt-kaise-beche', '/is-inrp2p-safe'],
  led: 'SELL',
  rate: 'SELL_USDT',
  live: {
    title: [`Sell USDT in India: market rate {rupees}, with escrow | ${SITE_NAME}`],
    description: ['Sell USDT in India at one firm rate for your whole amount. 1 USDT is about {rupees} on the market today, and yours waits in escrow until the rupees are in your own bank.'],
    lede: ['Without sending your USDT to a stranger first. Today, {day}, 1 USDT sells for {rate}.'],
    faq: [
      {
        question: 'What will I be paid for {sample} in India?',
        answer: ['About {worth} at the market’s rate now ({when}). Your quote gives the exact rupees before you accept, with the network fee already counted.'],
      },
    ],
  },
  faq: [
    {
      question: 'How do I sell USDT in India without sending first?',
      answer: 'Sell through escrow. On INRP2P your USDT waits in an escrow address, the rupees must come from the buyer’s own account, and the USDT is released only when you confirm them.',
    },
    {
      question: 'What if the buyer sends a fake payment screenshot?',
      answer: 'A screenshot changes nothing here. The USDT is released only when you confirm the rupees in your own bank account; until then it stays in escrow.',
    },
    {
      question: 'Does the buyer see my bank account?',
      answer: 'Only the account they pay into, only for this deal, and only while it is theirs to pay. Nothing else about you is shown to them, and neither of you sees the other’s rate.',
    },
    {
      question: 'Can I trust an SMS that says I was paid?',
      answer: 'Count it only if it comes under your bank’s own name. Anyone can send a message from a phone number that says you were paid, so your bank app is the surest place to look.',
    },
  ],
};

const BUY_IN_INDIA: SitePage = {
  path: '/buy-usdt-in-india',
  title: `Buy USDT in India safely — escrow before you pay | ${SITE_NAME}`,
  description:
    'Buy USDT in India with the USDT locked in escrow before you pay: one firm rate for the whole amount, rupees bank to bank, USDT to your own wallet.',
  h1: 'Buy USDT in India',
  lede: 'The USDT is locked before you pay a rupee.',
  sections: [
    {
      heading: 'Why escrow comes first',
      body: [
        'Buying in a chat means paying a stranger and hoping. Here the trader’s USDT is locked in this deal’s escrow address before you are asked to pay.',
        'Then you pay from your own bank account, and the escrow releases the USDT to your wallet once the trader confirms your rupees.',
      ],
    },
    {
      heading: 'What you need',
      body: [
        'An account opened with your email, the bank account you pay from, and the TRON wallet the USDT goes to, added once before your first deal.',
      ],
    },
    {
      heading: 'Check before you pay',
      body: [
        'The USDT is locked first. Your deal says so before it shows you where to pay, and until then there is nothing to pay.',
        'The account is the deal’s. Pay only the account your deal shows, and never one sent to you in the chat or anywhere else.',
        'The amount is exact. Send it in one payment from your own account, so the seller finds one credit that matches the deal.',
      ],
    },
    {
      heading: 'Paying by UPI: check the name',
      body: [
        'Copy the UPI ID from the deal into your UPI app. Before you enter your PIN, your app shows the name behind the UPI ID, and it must be the name your deal gives you.',
        'Another name? Do not pay. Say what your app shows, and the deal moves you to the seller’s bank account instead while INRP2P checks the UPI ID.',
      ],
    },
    {
      heading: 'After you pay: the reference',
      body: [
        'Find the reference in your payment app: “UTR”, “UPI transaction ID” or “UPI Ref No.” for UPI, or the transfer’s reference for a bank transfer. Write it on the deal’s slip and press “I paid”.',
        'Add a photo of the receipt if you have one. The seller sees it for what it is, your screenshot, and still checks their own bank.',
        'Once you have said you paid, the deal is never cancelled for time. The USDT stays locked for you while the seller checks.',
      ],
    },
    {
      heading: 'If something goes wrong',
      body: [
        'Every step has a time limit. If the trader never locks the USDT, you never pay.',
        'If you paid and the seller does not confirm in time, INRP2P follows it up with them, and what their bank shows decides it.',
      ],
    },
    {
      heading: 'If the seller says it never arrived',
      body: [
        'INRP2P checks with the seller’s bank, and your USDT stays locked in escrow meanwhile. Add your side on the deal: the reference, when you paid, and the account you paid from.',
        'If INRP2P finds you paid, the escrow releases the USDT to your wallet. If it finds your money never reached the seller, the deal is cancelled, and you should not pay again for it.',
      ],
    },
  ],
  priority: 0.8,
  related: ['/inr-to-usdt', '/usdt-p2p-scams', '/usdt-kaise-kharide', '/is-inrp2p-safe'],
  led: 'BUY',
  rate: 'BUY_USDT',
  live: {
    title: [`Buy USDT in India: market rate {rupees}, escrow first | ${SITE_NAME}`],
    description: ['Buy USDT in India at one firm rate for your whole amount. 1 USDT costs about {rupees} on the market today, and it is locked in escrow before you pay.'],
    lede: ['The USDT is locked before you pay a rupee. Today, {day}, 1 USDT costs {rate}.'],
    faq: [
      {
        question: 'How much USDT can I buy with {sample}?',
        answer: ['About {worth} at the market’s rate now ({when}). Your quote gives the exact USDT before you pay, with the network fee already counted.'],
      },
    ],
  },
  faq: [
    {
      question: 'How do I buy USDT in India without paying a stranger first?',
      answer: 'Buy through escrow. On INRP2P the trader’s USDT is locked in escrow before you pay, and every trader was reviewed before their first deal.',
    },
    {
      question: 'What if the trader does not release the USDT?',
      answer: 'The trader does not hold it: the escrow does. Once they confirm your rupees it goes to your wallet. If they say nothing arrived, or do not answer in time, INRP2P checks with their bank and decides. If you paid, the USDT is yours.',
    },
    {
      question: 'What if my time to pay runs out?',
      answer: 'If you have already sent the money, say so on the deal straight away, before it closes. If you have not paid yet, do not pay now. The deal is cancelled, and the seller’s USDT goes back to them.',
    },
  ],
};

const OTC_INDIA: SitePage = {
  path: '/usdt-otc-india',
  title: `USDT OTC in India — large P2P deals with escrow | ${SITE_NAME}`,
  description:
    'Large USDT deals in India: one firm rate for the whole amount, the USDT in escrow, rupees bank to bank, and a receipt for every deal.',
  h1: 'USDT OTC in India',
  lede: 'One firm rate for the whole amount, however large, and escrow on every deal.',
  sections: [
    {
      heading: 'One price for the whole deal',
      body: [
        'Ask with the whole amount and get one firm rate for all of it, not a book that fills piece by piece. It holds until its expiry; accept, and it is locked.',
      ],
    },
    {
      heading: 'How a large amount is priced',
      body: [
        'Ask with the whole amount. When a trader’s standing offer can take all of it, your firm price comes from that offer.',
        'When none can, the request goes to the traders who could fill it. Each bids one rate for the whole amount, and the winning bid becomes your firm price.',
        'A larger amount can take a moment longer. Your screen says by when the price will appear, and it appears there by itself.',
      ],
    },
    {
      heading: 'When nobody can fill it yet',
      body: [
        'Your request waits instead of closing, for as long as you choose, and traders who could fill it are told a client is waiting.',
        'When a price is found, you get a message, and the price is held for you while you come back to it. Add your own price to the request, and no quote outside it is ever sent to you.',
        'Every trader deals within limits of their own, and a large amount goes only to a trader whose limits can carry it.',
      ],
    },
    {
      heading: 'Traders who run their own desk',
      body: [
        'Traders and brokers on INRP2P run their own exchange: a page, prices and deal links for their clients. Every deal through them carries the same escrow.',
        'A deal link opens the price on your phone. Taking it needs you to sign in: holding a link is not authority to trade.',
      ],
    },
    {
      heading: 'Settling a large deal',
      body: [
        'However large the deal, its USDT waits in one escrow address made for it alone, and is paid out in one transfer once the rupees are confirmed.',
        'The rupees go bank to bank, in one payment of the exact amount. For a large sum the deal offers RTGS or NEFT, and whoever is paid confirms the credit from their own bank.',
      ],
    },
    {
      heading: 'What is recorded',
      body: [
        'Every deal keeps its rate, its payments and its receipt, as a document, CSV and JSON. Your team can share one account, and you choose who may accept a price.',
      ],
    },
  ],
  priority: 0.7,
  related: ['/usdt-premium-india', '/sell-usdt-in-india', '/buy-usdt-in-india', '/p2p-merchant-india'],
  led: 'OTC',
  faq: [
    {
      question: 'Can I get one price for a large amount?',
      answer: 'Ask with the whole amount. One firm rate comes back for all of it when a trader can fill it; when none can, you are told plainly rather than given part of a price.',
    },
    {
      question: 'Can my team trade on one account?',
      answer: 'Yes. Invite the people you trade with, and choose who may accept a price.',
    },
    {
      question: 'Do traders see who is asking?',
      answer: 'When they bid, they see the side, the amount and when bidding closes. They do not see who asks, and on the deal whoever pays sees only the account they pay into, while they pay.',
    },
    {
      question: 'Can a large deal be paid in several transfers?',
      answer: 'No, the deal takes one payment. Banks often limit the first payments to a new payee, so check your bank’s limit before the deal starts.',
    },
    {
      question: 'Can I talk to someone before a large deal?',
      answer: 'Yes. Message the CEO on Telegram and talk it through before you ask for a price.',
    },
  ],
};

/**
 * The fear behind most first deals in India: a bank account frozen after a P2P sale. Told as the mechanism that causes it
 * (rupees that are someone else's money) and the rule that shuts it out here (ADR 0019 own-account payments, ADR 0030 the
 * payer check), with no promise about what a bank does.
 */
const BANK_FREEZE: SitePage = {
  path: '/p2p-bank-account-freeze',
  title: `Bank account frozen after P2P? How to avoid it | ${SITE_NAME}`,
  description:
    'Why bank accounts in India get frozen after P2P USDT deals, and how INRP2P refuses third-party rupees so the money you receive comes only from the buyer’s own account.',
  h1: 'Bank account frozen after a P2P deal?',
  lede: 'Most freezes start with rupees from someone you never dealt with. On INRP2P those rupees are refused and sent back.',
  sections: [
    {
      heading: 'Why P2P sellers get frozen',
      body: [
        'In a chat deal the rupees can come from anyone. Sometimes they are someone else’s money: a person who was cheated, paying through an account rented for the purpose.',
        'When that person complains, the complaint follows the money to every account it reached, and yours is frozen with it. Often the seller’s only mistake was taking rupees from an account that was not the buyer’s own.',
      ],
    },
    {
      heading: 'Only the buyer’s own account can pay you',
      body: [
        'On INRP2P the rupees must come from the bank account the buyer added before the deal, in their own name. Rupees from any other account or name are refused and sent back.',
        'Your USDT stays in escrow meanwhile. The deal goes on only with rupees from the right account, or unwinds when its time runs out.',
      ],
    },
    {
      heading: 'Traders checked before their first deal',
      body: ['Every trader on INRP2P is reviewed before their first deal and pays only from accounts registered in advance. Nobody turns up halfway with a new account.'],
    },
    {
      heading: 'A record of every deal, ready to show',
      body: [
        'Every deal keeps its rate, both sides’ accounts, the payment references and a receipt, as a document, CSV and JSON.',
        'If your bank ever asks where a payment came from, you show the deal’s whole record, not a chat and a few screenshots.',
      ],
    },
    {
      heading: 'Habits that keep your account clean',
      body: [
        'Take rupees only from the account named on the deal. Never accept a friend’s or a company’s account in its place, whatever the story.',
        'Keep your trading to one bank account, keep every receipt, and never move a deal to a private chat to save time.',
      ],
    },
  ],
  priority: 0.8,
  related: ['/usdt-p2p-scams', '/is-inrp2p-safe', '/sell-usdt-in-india', '/usdt-otc-india'],
  led: 'CLEAN ₹',
  faq: [
    {
      question: 'Why do banks freeze accounts after P2P crypto deals?',
      answer: 'Usually because the rupees received were traced to a fraud complaint: someone else’s money, passed on through the buyer. The account it landed in is frozen with it, even when its owner knew nothing.',
    },
    {
      question: 'Can INRP2P promise my account will never be frozen?',
      answer: 'Nobody can promise what a bank will do. INRP2P shuts the most common way in: rupees from anyone but the buyer’s own account are refused and sent back, and every deal leaves a full record.',
    },
    {
      question: 'What happens if a buyer pays from someone else’s account?',
      answer: 'The payment is refused and sent back, and your USDT stays in escrow. The deal waits for rupees from the buyer’s own account, or unwinds when its time runs out.',
    },
    {
      question: 'Is selling USDT through escrow safer than in a chat?',
      answer: 'On both sides of the risk. Your USDT is never sent to a person on trust, and the rupees can come only from the buyer’s own registered account.',
    },
  ],
};

/** The scams people search for by name before a first P2P deal, each answered by the step of the deal that stops it. */
const SCAMS: SitePage = {
  path: '/usdt-p2p-scams',
  title: `USDT P2P scams in India and how to avoid them | ${SITE_NAME}`,
  description:
    'The USDT P2P scams people in India meet most — “send first”, fake payment screenshots, third-party rupees, a rate that changes, silence — and how escrow takes each one apart.',
  h1: 'USDT P2P scams in India',
  lede: 'Every one of them needs you to trust a stranger for a moment. Escrow takes that moment away.',
  sections: [
    {
      heading: '“Send first, I pay right after”',
      body: [
        'The oldest one. Once your USDT has left your wallet, nothing makes the other side pay.',
        'On INRP2P nobody sends to a person. The USDT goes into an escrow address made for the deal, and only INRP2P can release it.',
      ],
    },
    {
      heading: 'The fake payment screenshot',
      body: [
        'An edited screenshot, a fake bank message, a “pending” transfer that never lands.',
        'Here the USDT is released only when the seller sees the rupees in their own bank account. A screenshot changes nothing.',
      ],
    },
    {
      heading: 'Rupees from someone else',
      body: [
        'The buyer pays with another person’s money: the victim of a different fraud, or an account rented for the job. Weeks later the complaint reaches your bank.',
        'On INRP2P rupees from anyone but the buyer’s own account are refused and sent back.',
      ],
    },
    {
      heading: '“Rate changed, send a bit more”',
      body: ['The price moves in the middle of the deal, and so does the ask. Here one firm rate is fixed for the whole amount the moment you accept, and nobody can change it after.'],
    },
    {
      heading: 'A new address, just this once',
      body: [
        'A message asking you to send to a different address, or on a different network. A TRON transfer cannot be recalled once it is final.',
        'Here you send only to the escrow address shown on your deal, and the USDT you buy goes only to the wallet you added before your first deal.',
      ],
    },
    {
      heading: 'The one who goes quiet',
      body: ['Halfway through, the other side stops answering and your money waits with them. Here every step has a time limit: miss it and the deal unwinds, and the USDT goes back where it came from.'],
    },
  ],
  priority: 0.7,
  related: ['/p2p-bank-account-freeze', '/is-inrp2p-safe', '/buy-usdt-in-india', '/sell-usdt-in-india'],
  led: 'NO SCAMS',
  faq: [
    {
      question: 'What is the most common USDT P2P scam in India?',
      answer: 'Being asked to send first, then paid with a fake screenshot or not at all. Escrow removes it: nobody sends to a person, and nothing is released before the rupees are in the seller’s own bank account.',
    },
    {
      question: 'Is P2P crypto trading safe in India?',
      answer: 'As safe as the deal’s weakest step. Trade with escrow, take rupees only from the other side’s own account, release only on money in your bank, and keep every deal’s record.',
    },
    {
      question: 'Someone wants to finish the deal on WhatsApp. Should I?',
      answer: 'No. Outside the deal there is no escrow, no time limit and no record. On INRP2P the chat, the payments and the release all happen inside the deal.',
    },
  ],
};

/** The question a person asks before a first deal with a name they have just heard of — answered with the mechanism. */
const IS_IT_SAFE: SitePage = {
  path: '/is-inrp2p-safe',
  title: `Is INRP2P safe? How your USDT is protected | ${SITE_NAME}`,
  description:
    'What INRP2P does with your USDT and rupees on every deal: an escrow address per deal, rupees bank to bank between own accounts, reviewed traders, time limits and disputes.',
  h1: 'Is INRP2P safe?',
  lede: 'Judge it by what happens to your money on a deal. Here is all of it, step by step.',
  sections: [
    {
      heading: 'Your USDT waits in escrow, not with a person',
      body: [
        'Each deal gets its own escrow address on TRON. Only INRP2P can move what is in it, and only where the deal says: to the buyer once the seller confirms the rupees, or back where it came from if the deal unwinds.',
        'An escrow is an address on the chain, so what is in it can be looked up on any TRON explorer.',
      ],
    },
    {
      heading: 'Your rupees never pass through INRP2P',
      body: ['They go bank to bank, by UPI, IMPS, NEFT or RTGS, between your own account and the other side’s own account. Rupees from anyone else are refused and sent back.'],
    },
    {
      heading: 'Every trader is reviewed',
      body: ['A trader is reviewed by INRP2P before their first deal and pays only from accounts registered in advance.'],
    },
    {
      heading: 'When something goes wrong',
      body: [
        'Every step has a time limit, and a deal nobody finishes unwinds. The price cannot change once you accept it.',
        'If the seller says the rupees never arrived, the deal stops and the USDT stays in escrow until INRP2P decides, on the bank’s evidence.',
      ],
    },
    {
      heading: 'People you can reach',
      body: ['INRP2P posts its news on its official Telegram channel, and its CEO answers on Telegram in person. Both are at the foot of every page.'],
    },
  ],
  priority: 0.6,
  related: ['/about', '/usdt-p2p-scams', '/p2p-bank-account-freeze', '/buy-usdt-in-india'],
  led: 'SAFE',
  faq: [
    {
      question: 'Is INRP2P legit?',
      answer: 'Judge it by the mechanism. You never send USDT to a person, you never pay a stranger before the USDT is locked, and every deal ends with a receipt. Start with a small deal and watch each step yourself.',
    },
    {
      question: 'Who holds my USDT during a deal?',
      answer: 'The deal’s own escrow address. It releases only where the deal says: to the buyer once the seller confirms the rupees, or back where it came from.',
    },
    {
      question: 'Who do I talk to if something goes wrong?',
      answer: 'Press “Ask Bhai” on the deal. He knows your deal and brings in a person from INRP2P when you need one. For anything else, the CEO answers on Telegram.',
    },
  ],
};

/**
 * Who runs INRP2P (DECISIONS D-50): who somebody deals with, which person they can write to, which accounts are ours, how
 * INRP2P earns and who writes these pages. People put money in on the strength of it, so it holds only what is true and
 * can be checked. Beside its words are `ABOUT_WORDS`, drawn by the page itself (`_landing/about`).
 */
const ABOUT: SitePage = {
  path: '/about',
  title: `Who runs INRP2P: the people, the robot, our accounts | ${SITE_NAME}`,
  description:
    'Who is behind INRP2P: its CEO, its director Arjun in Bengaluru, and Bhai, the robot that runs every deal. Which Telegram, YouTube and LinkedIn accounts are really ours.',
  h1: 'Who runs INRP2P',
  lede: 'A robot runs every deal, and people answer for it. Here is who is who, which accounts are really ours, and how INRP2P earns.',
  sections: [
    {
      heading: 'A person decides a dispute',
      body: [
        'Bhai reads the deal and speaks in it. He never decides who is right. When a payment is disputed, the USDT stays in escrow until a person at INRP2P has seen the bank’s evidence.',
        'You can ask for that person at any moment of a deal. Tell Bhai, and they join its chat.',
      ],
    },
    {
      heading: 'How INRP2P earns',
      body: [
        'A trader gives INRP2P {fee} of the USDT in each deal on their exchange. In a deal without a trader, INRP2P keeps the difference between the buying and the selling price.',
        'For you both are already inside the price you accept. One line is added to it, the network fee: what TRON charges for the deal’s escrow and its transfers. You see it before you say yes.',
      ],
    },
    {
      heading: 'Who writes these pages',
      body: [
        'INRP2P does, from how its own deals work.',
        'The rate on them is not ours. It is India’s P2P market’s, read through the day with the time beside it, and every recorded day can be downloaded from the USDT premium page.',
      ],
    },
  ],
  priority: 0.6,
  related: ['/is-inrp2p-safe', '/usdt-p2p-scams', '/usdt-to-inr', '/usdt-otc-india'],
  led: 'MAY I HELP YOU',
  about: true,
  faq: [
    {
      question: 'Who is behind INRP2P?',
      answer: 'Its CEO and its director, Arjun, who is based in Bengaluru. You can write to both on Telegram, at the addresses on this page. Bhai, at the window, is a robot.',
    },
    {
      question: 'Is Bhai a real person?',
      answer: 'No. Bhai is a robot, and this page says so. When you want a person, ask him inside your deal, or write to the CEO on Telegram.',
    },
    {
      question: 'Someone wrote to me as INRP2P. How do I check?',
      answer: 'Open this page yourself and find the account in the list. A name and a picture are easy to copy, so compare the address letter by letter. If it is not here, ask the CEO before you send anything.',
    },
    {
      question: 'Can I work with INRP2P?',
      answer: 'Yes. With USDT to sell, open an exchange of your own on INRP2P. An OTC desk or a payment business writes to us from the partners’ page.',
    },
  ],
};

/**
 * India's USDT premium: how much more USDT costs in rupees than the dollar, on the P2P market and on the exchanges, now
 * and day by day (ADR 0053 §8). For somebody who searches the figure, and for whoever writes about it.
 */
const PREMIUM: SitePage = {
  path: '/usdt-premium-india',
  title: `USDT premium in India today, live: P2P and exchanges | ${SITE_NAME}`,
  description:
    'How much more USDT costs in India than the dollar, live and day by day: on P2P and on Indian exchanges, against the European Central Bank’s rate. Free to cite, with the data.',
  h1: 'India’s USDT premium today',
  lede: 'Abroad, USDT is a dollar. In India it costs more. P2P has one price and the exchanges another: here are both, live and day by day.',
  sections: [
    {
      heading: 'What the premium is',
      body: [
        'USDT is worth one dollar the world over. India pays more for it in rupees, because more people here want USDT than reaches the market.',
        'The premium is that difference: how far USDT’s rupee price in India sits over the dollar’s, as a share of the dollar.',
      ],
    },
    {
      heading: 'Why P2P and the exchanges differ',
      body: [
        'They are two markets. On an exchange, its users trade with each other. On P2P, a buyer pays a seller’s bank account directly.',
        'Each finds its own price. When more people come to P2P to buy than to sell, P2P stands higher. That is the orange on the chart above.',
      ],
    },
    {
      heading: 'Why a search shows you a lower rate',
      body: [
        'Most converters take the dollar’s exchange rate and call it USDT’s. That is the price abroad, not what a buyer in India pays you.',
        'The P2P price on this page is India’s own: the one you sell at.',
      ],
    },
    {
      heading: 'If you sell USDT',
      body: [
        'The premium is yours. You sell at the P2P rate, not the exchanges’ and not the dollar’s, and the difference reaches you in rupees.',
        'On INRP2P your USDT waits in escrow until the rupees are in your bank, so you collect the premium without sending first.',
      ],
    },
    {
      heading: 'If you buy USDT',
      body: ['You pay the premium. Check it before you buy, and buy where one firm rate covers your whole amount, with the USDT locked in escrow before you pay a rupee.'],
    },
    {
      heading: 'How it is measured',
      body: [
        'P2P: the middle of the buy and sell rates on India’s P2P market (Binance P2P, by UPI, for a deal of ten thousand rupees), read every five minutes. If it cannot be read for a while, its last distance from the exchanges is kept, for three days at most.',
        'The exchanges: the middle of the buy and sell prices on WazirX and CoinDCX, two of India’s largest rupee exchanges, read at the same moments.',
        'The dollar: the European Central Bank’s reference rates, rupees per euro over dollars per euro, published each working day. Each day is measured against the latest rate published for it; a weekend keeps Friday’s.',
        'A day’s figure is its average, in India’s time, and today’s is its average so far. The exchanges’ days begin in early November, the P2P ones in mid-December: that is when we began to read each.',
      ],
    },
  ],
  priority: 0.8,
  related: ['/usdt-to-inr', '/aaj-ka-usdt-rate', '/inr-to-usdt', '/usdt-otc-india'],
  led: 'GAP',
  premium: true,
  live: {
    title: [],
    description: [],
    lede: [
      'Abroad, USDT is a dollar. In India today, {day}, it costs {premium} more on P2P, at {usdt}, and {exchangesPremium} more on the exchanges, at {exchanges}.',
      'Abroad, USDT is a dollar. In India it costs {premium} more on P2P today, {day}: {usdt} against the dollar’s {dollar}.',
      'Abroad, USDT is a dollar. In India it costs {exchangesPremium} more on the exchanges today, {day}: {exchanges} against the dollar’s {dollar}.',
    ],
    faq: [
      {
        question: 'What is the USDT premium in India today?',
        answer: [
          'On P2P it is {premium} over the dollar, at {usdt} for 1 USDT. On Indian exchanges it is {exchangesPremium}, at {exchanges}. The dollar is {dollar} ({when}). Both move through the day.',
          'On P2P it is {premium} over the dollar: 1 USDT is {usdt}, and the dollar is {dollar} ({when}). It moves through the day with India’s market.',
          'On Indian exchanges it is {exchangesPremium} over the dollar: 1 USDT is {exchanges}, and the dollar is {dollar} ({when}). It moves through the day with India’s market.',
        ],
      },
    ],
  },
  faq: [
    {
      question: 'What is the USDT premium in India today?',
      answer: 'It is at the top of this page, live, on P2P and on Indian exchanges, with each recent day under it. It moves through the day with India’s market.',
    },
    {
      question: 'Why is the USDT price higher on P2P than on an exchange?',
      answer: 'They are two markets. On an exchange, its users trade with each other. On P2P, a buyer pays a seller’s bank account directly, and more people come there to buy USDT than to sell it. That holds its price up.',
    },
    {
      question: 'Why does USDT cost more than a dollar in India?',
      answer: 'More people in India want USDT than reaches the market, and that demand sets the rupee price. Abroad USDT trades at its dollar; here it trades over it.',
    },
    {
      question: 'Why does Google show a lower USDT rate?',
      answer: 'Most converters show the dollar’s exchange rate as USDT’s. India’s own market pays more, and that is the rate you sell at.',
    },
    {
      question: 'Is USDT still worth one dollar?',
      answer: 'Yes. Abroad it trades at its dollar. The premium is India’s price for it in rupees, not a change in USDT.',
    },
    {
      question: 'Can I use these figures?',
      answer: 'Yes. They are published under Creative Commons Attribution: use them freely, with a link to this page. Both prices, day by day, are also here as a CSV file.',
    },
  ],
};

/**
 * Today's rate in Hinglish, the way India types it ("aaj ka usdt rate"): the rate with its day, what a converter that
 * shows the dollar leaves out, the last days. `/usdt-to-inr` answers the same search in English.
 */
const RATE_HINGLISH: SitePage = {
  path: '/aaj-ka-usdt-rate',
  title: `Aaj ka USDT rate: India me 1 USDT kitne ka hai | ${SITE_NAME}`,
  description:
    'Aaj ka USDT rate India ke apne P2P market se, live: 1 USDT kitne rupees ka hai, pichhle dino ka rate, aur aapke amount ke kitne rupees bante hain.',
  h1: 'Aaj ka USDT rate',
  lede: 'India me USDT dollar se mehnga bikta hai. Yahan India ka rate dekho aur ek firm rate par becho, escrow ke saath.',
  sections: [
    {
      heading: 'Ye rate kahan se aata hai',
      body: [
        'India ke apne USDT market se: Binance P2P, jahan log din bhar UPI se USDT bechte aur kharidte hain. Rate har paanch minute me naya padha jaata hai.',
        'Ye market ka rate hai, INRP2P ka banaya hua nahi. Aapka apna firm rate quote me aata hai, poore amount ke liye.',
      ],
    },
    {
      heading: 'Google par rate kam kyu dikhta hai',
      body: [
        'Google aur zyadatar converter ek USDT ko ek dollar maan lete hain, aur dollar ka rate dikha dete hain. Bahar ke liye wo sahi hai, India ke liye nahi.',
        'India me USDT kharidne wale zyada hain, isliye wo dollar se mehnga bikta hai. Dollar ke rate par bech diya, to ye fark kharidne wale ki jeb me gaya.',
      ],
    },
    {
      heading: 'Din me rate kyu badalta hai',
      body: [
        'Rate kharidne aur bechne walon se banta hai: kharidar badhe to upar, bechne wale badhe to neeche. Subah ka rate shaam ko alag ho sakta hai.',
        'Har din ka average table me likha hai. Us se dikhta hai ki aaj ka rate pichhle dino se upar hai ya neeche.',
      ],
    },
    {
      heading: 'Is rate par kaise beche',
      body: [
        'Upar amount likho aur becho dabao. Poore amount ka ek firm rate aata hai, network fee alag line par, aur accept karne ke baad wo badalta nahi.',
        'Aapka USDT is deal ke escrow me rukta hai. Pehle rupees apne bank me dekho, phir confirm karo. Tabhi USDT aage jaata hai.',
      ],
    },
    {
      heading: 'Koi market se bahut upar ka rate de to',
      body: [
        'Ruk jao. Telegram ya WhatsApp par aisa rate dene wala aksar USDT pehle mangta hai, aur rupees kabhi nahi bhejta.',
        'Uske rate ko is page ke rate se milao, aur USDT kisi insaan ko seedha mat bhejo. Escrow ke bina achha rate kisi kaam ka nahi.',
      ],
    },
    {
      heading: 'Apne rate par bechna ho to',
      body: [
        'Request me apna rate likh do. Us se kam me aapka USDT nahi bikega.',
        'Market neeche ho to request chalti rehti hai, jab tak aap chaho. Rate milte hi aapko khabar aati hai, aur tab tak USDT aapke wallet me hi rehta hai.',
      ],
    },
  ],
  priority: 0.9,
  related: ['/usdt-kaise-beche', '/usdt-to-inr', '/usdt-premium-india', '/p2p-bank-account-freeze'],
  led: 'AAJ KA RATE',
  rate: 'SELL_USDT',
  today: true,
  lang: 'hi-Latn',
  live: {
    title: [`Aaj ka USDT rate: India me {rupees}, {dollarRupees} nahi | ${SITE_NAME}`, `Aaj ka USDT rate: India me 1 USDT {rupees} ka | ${SITE_NAME}`],
    description: [
      'India ke P2P market me aaj 1 USDT lagbhag {rupees} ka bik raha hai. Zyadatar converter dollar ka {dollarRupees} dikhate hain. Live rate, pichhle din, aur aapke amount ke rupees.',
      'India ke P2P market me aaj 1 USDT lagbhag {rupees} ka bik raha hai. Live rate dekho, pichhle dino se milao, aur apne amount ke rupees jaano.',
    ],
    lede: [
      'Aaj, {day}, India me 1 USDT {rate} me bik raha hai. Zyadatar converter dollar ka rate dikhate hain, {dollar}. {sample} par ye {more} kam hai.',
      'Aaj, {day}, India me 1 USDT {rate} me bik raha hai. Ek firm rate par becho: USDT escrow me rehta hai jab tak rupees aapke bank me nahi aa jaate.',
    ],
    faq: [
      {
        question: 'Aaj 1 USDT ka rate kitna hai?',
        answer: ['India ke P2P market me 1 USDT {rate} ka hai ({when}). Rate din bhar badalta hai. Aapka firm rate quote ke saath aata hai, poore amount ke liye.'],
      },
      {
        question: '{sample} ke kitne rupees milenge?',
        answer: [
          'India ke rate par lagbhag {worth}. Jo converter ek USDT ko ek dollar ginta hai, wo {dollarWorth} dikhata hai, yani {more} kam.',
          'Abhi ke market rate par lagbhag {worth}. Quote me rupees paise tak likhe hote hain, accept karne se pehle.',
        ],
      },
    ],
  },
  faq: [
    {
      question: 'Aaj 1 USDT ka rate kitna hai?',
      answer: 'Is page par sabse upar likha hai, aur din bhar badalta hai. Aapka firm rate quote ke saath aata hai, poore amount ke liye.',
    },
    {
      question: 'Google par USDT ka rate kam kyu hai?',
      answer: 'Wahan dollar ka rate dikhta hai. India me USDT us se mehnga bikta hai, aur bechne wale ko India ka rate milta hai.',
    },
    {
      question: 'Rupees kaise milte hain?',
      answer: 'UPI, IMPS, NEFT ya RTGS se, trader ke apne bank account se seedha aapke account me.',
    },
    {
      question: 'Accept karne ke baad rate badal sakta hai?',
      answer: 'Nahi. Jo rate aapne accept kiya, poori deal usi par hoti hai, market kahin bhi jaaye.',
    },
    {
      question: 'Kya rate dekhne ke liye account chahiye?',
      answer: 'Nahi, rate sabke liye khula hai. Account tab chahiye jab aap bechna ya kharidna chaho.',
    },
  ],
};

/**
 * The two deals in Hinglish, the way people in India type them into a search box. The same mechanism and the same facts
 * as the English guides, in their words; the product's own terms (escrow, firm rate, UPI) stay as people use them.
 */
const SELL_HINGLISH: SitePage = {
  path: '/usdt-kaise-beche',
  title: `USDT kaise beche — rupees me, escrow ke saath | ${SITE_NAME}`,
  description:
    'USDT ko INR me kaise beche, bina dhokhe ke: poore amount ke liye ek firm rate, aur aapka USDT escrow me rehta hai jab tak rupees aapke bank me nahi aa jaate.',
  h1: 'USDT kaise beche',
  lede: 'USDT ko rupees me becho, ek firm rate par. Aapka USDT escrow me rehta hai jab tak rupees aapke bank me nahi aa jaate.',
  sections: [
    {
      heading: 'Rate kaise milta hai',
      body: [
        'Batao kitna USDT bechna hai, ya kitne rupees chahiye. Poore amount ke liye ek firm rate aata hai, market ke rate par, expiry ke saath.',
        'Network fee quote me alag line par dikhti hai, to accept karne se pehle pata hota hai ki haath me kitna aayega.',
      ],
    },
    {
      heading: 'Aapka USDT kahan rukta hai',
      body: [
        'Aap USDT TRON (TRC20) par ek escrow address par bhejte ho, jo sirf aapki deal ke liye bana hai. Use sirf INRP2P chala sakta hai, aur sirf wahi jo deal me likha hai.',
        'Transfer tab gina jaata hai jab chain use final kar deti hai, sirf dikhne par nahi.',
      ],
    },
    {
      heading: 'Rupees aap tak kaise aate hain',
      body: [
        'Ek reviewed trader apne khud ke bank account se pay karta hai: UPI, IMPS, NEFT ya RTGS. Kisi aur ke account se aaye rupees wapas bhej diye jaate hain.',
        'Aap apna bank check karke confirm karte ho. Tabhi USDT trader ko release hota hai, aur deal ki receipt banti hai.',
      ],
    },
    {
      heading: 'Agar kuch gadbad ho',
      body: [
        'Har step ka time limit hai. Buyer ne apna time miss kiya to deal cancel ho jaati hai aur aapka USDT wapas wahin chala jaata hai jahan se aaya tha.',
        'Buyer kahe ki paise bhej diye aur aapke bank me kuch nahi dikhe, to deal par bolo: USDT escrow me hi rehta hai, aur INRP2P bank ke saboot par faisla karta hai.',
      ],
    },
  ],
  priority: 0.7,
  related: ['/aaj-ka-usdt-rate', '/usdt-kaise-kharide', '/sell-usdt-in-india', '/p2p-bank-account-freeze'],
  led: 'BECHO',
  rate: 'SELL_USDT',
  lang: 'hi-Latn',
  faq: [
    {
      question: 'USDT ko INR me kaise convert kare?',
      answer: 'Amount batao aur firm rate accept karo. USDT escrow address par bhejo. Trader apne account se aapke bank me rupees bhejta hai, aap confirm karte ho, tabhi USDT release hota hai.',
    },
    {
      question: 'Kya UPI se paise milenge?',
      answer: 'Haan. Apna UPI ID ya bank account ek baar add karo. Trader apne khud ke account se UPI, IMPS, NEFT ya RTGS se pay karta hai.',
    },
    {
      question: 'Kya USDT pehle bhejna safe hai?',
      answer: 'Aap USDT kisi insaan ko nahi, apni deal ke escrow address par bhejte ho. Wo wahin rehta hai jab tak aap rupees aane ka confirm nahi karte.',
    },
    {
      question: 'Fake payment screenshot aaye to?',
      answer: 'Screenshot se kuch nahi badalta. USDT tabhi release hota hai jab aap apne bank me rupees dekh kar confirm karte ho.',
    },
    {
      question: 'Google par USDT ka rate kam kyu dikhta hai?',
      answer: 'Google aksar dollar ka rate dikhata hai. India me USDT us se zyada me bikta hai, aur bechne wale ko India ka rate milta hai. Aaj ka fark INRP2P ke premium page par dikhta hai.',
    },
  ],
};

const BUY_HINGLISH: SitePage = {
  path: '/usdt-kaise-kharide',
  title: `USDT kaise kharide — UPI se, escrow pehle | ${SITE_NAME}`,
  description:
    'Rupees se USDT kaise kharide, bina dhokhe ke: poore amount ke liye ek firm rate, aur USDT escrow me lock hota hai aapke ek bhi rupee bhejne se pehle. UPI, IMPS, NEFT, RTGS.',
  h1: 'USDT kaise kharide',
  lede: 'Rupees se USDT kharido, ek firm rate par. USDT escrow me lock hota hai, aapke ek bhi rupee bhejne se pehle.',
  sections: [
    {
      heading: 'Rate kaise milta hai',
      body: [
        'Batao kitna USDT chahiye, ya kitne rupees lagane hain. Poore amount ke liye ek firm rate aata hai, market ke rate par, expiry ke saath.',
        'Network fee quote me alag line par hoti hai. Accept karo, aur rate deal me lock ho jaata hai.',
      ],
    },
    {
      heading: 'Pehle escrow, phir payment',
      body: [
        'Ek reviewed trader pehle USDT is deal ke apne escrow address me daalta hai. Aapse pay karne ko tabhi kaha jaata hai jab USDT wahan aa jaaye.',
        'Aap apne khud ke bank account se trader ke account me pay karte ho, UPI, IMPS, NEFT ya RTGS se. Rupees INRP2P se hokar nahi jaate.',
      ],
    },
    {
      heading: 'USDT kahan aata hai',
      body: [
        'Aapke apne TRON (TRC20) wallet me, jo aapne account me add kiya hai, aur kahin nahi. Trader rupees confirm karta hai aur escrow USDT aapko bhej deta hai.',
        'Wallet pehli deal se pehle ek baar add hota hai, jaan-boojh kar: jaldi me type kiya address is market ki sabse mehngi galti hai.',
      ],
    },
    {
      heading: 'Kharidne se pehle premium dekho',
      body: ['India me USDT dollar se mehnga bikta hai. Kharidne se pehle aaj ka premium dekho, aur wahan kharido jahan poore amount ka ek firm rate ho.'],
    },
  ],
  priority: 0.7,
  related: ['/usdt-kaise-beche', '/inr-to-usdt', '/buy-usdt-in-india', '/usdt-p2p-scams'],
  led: 'KHARIDO',
  rate: 'BUY_USDT',
  lang: 'hi-Latn',
  faq: [
    {
      question: 'INR se USDT kaise kharide?',
      answer: 'Amount batao aur firm rate accept karo. Trader USDT escrow me lock karta hai, phir aap apne bank se pay karte ho. Trader rupees confirm karta hai aur USDT aapke wallet me aata hai.',
    },
    {
      question: 'Kya pehle pay karna padta hai?',
      answer: 'Nahi. Aap tabhi pay karte ho jab trader ka USDT aapki deal ke escrow me lock ho chuka ho.',
    },
    {
      question: 'Kya UPI se USDT kharid sakte hain?',
      answer: 'Haan, apne khud ke bank account se UPI, IMPS, NEFT ya RTGS se. Kisi aur ke account se payment wapas ho jaati hai.',
    },
    {
      question: 'Kaunsa wallet chalega?',
      answer: 'Koi bhi TRON (TRC20) wallet jo aapke control me ho. Ek baar add karo, USDT wahi jaata hai aur kahin nahi.',
    },
  ],
};

/**
 * The trader's door from search: people looking to earn on USDT as a P2P merchant. Money first (TRADER_TERMS, filled in
 * by `withTerms`), then what stops costing them and the exchange they get; its actions open an exchange, not a deal.
 */
const MERCHANT: SitePage = {
  path: '/p2p-merchant-india',
  title: `Become a USDT P2P merchant in India — earn {margin} | ${SITE_NAME}`,
  description:
    'Run your own USDT exchange in India on INRP2P: your page, your clients and prices that follow the market, at the margin you set. INRP2P takes {fee} of a deal.',
  h1: 'Become a USDT P2P merchant in India',
  lede: 'Your own exchange, ready once INRP2P approves you. Keep your margin; INRP2P takes {fee} of a deal and holds the escrow on every one.',
  sections: [
    {
      heading: 'Where the margin comes from',
      body: [
        'Buyers in India pay over the market for USDT, and sellers want rupees without the risk. A merchant with good prices stands in the middle and keeps the difference.',
        'Traders in India commonly work at {margin} over the market. You set yours, and your prices can follow the market by themselves.',
      ],
    },
    {
      heading: 'What INRP2P takes, and what it does',
      body: [
        '{fee} of each deal your own exchange fills. The rest of your margin is yours.',
        'For that, every deal runs through INRP2P’s escrow, every client pays from their own account, and every deal is recorded with its receipt.',
      ],
    },
    {
      heading: 'What you stop paying for',
      body: [
        'Frozen accounts from third-party rupees: here they are refused and sent back. Fake screenshots: you release only on rupees in your bank.',
        'Posting rates all day: set your margin once. Clients who go quiet: every step has a time limit, and an unfinished deal unwinds.',
      ],
    },
    {
      heading: 'Your exchange, already built',
      body: ['Your page at your own address on INRP2P, deal links you send on WhatsApp or Telegram, prices with your limits, a team with roles, and Telegram alerts when it is your move.'],
    },
    {
      heading: 'Three steps to start',
      body: ['Apply with your email: who you are and what you can provide. Set your prices. Then share your page or a deal link with your clients.'],
    },
  ],
  priority: 0.8,
  related: ['/usdt-premium-india', '/usdt-otc-india', '/p2p-bank-account-freeze', '/usdt-p2p-scams'],
  led: 'EARN',
  audience: 'trader',
  faq: [
    {
      question: 'How much can a USDT P2P merchant earn in India?',
      answer: 'It depends on your USDT, how often it turns over and your margin. Traders in India commonly work at {margin} over the market; the trader page has an example you can set to your own figures.',
    },
    {
      question: 'What does INRP2P charge a merchant?',
      answer: '{fee} of each deal your own exchange fills, with the escrow on every one. Your margin over the market is yours.',
    },
    {
      question: 'Do I need my own website or app?',
      answer: 'No. Your page, your prices, deal links, a team and Telegram alerts come with your exchange on INRP2P.',
    },
    {
      question: 'Who can become a merchant?',
      answer: 'A trader or broker with USDT to sell and a bank account in their own name. INRP2P reviews every trader before a first deal.',
    },
  ],
};

/** The guides' own section words. */
/**
 * SuperCricket's public page (ADR 0051): the game where a search engine can read it. The game itself, the day's table
 * and India's match are drawn by the page (`_landing/cricket`); these are its words. Its figures — a prize, a date, a
 * match — are never written here: the page prints them from the prize list and the fixtures.
 */
const GAME: SitePage = {
  path: '/supercricket',
  title: `SuperCricket: free cricket game in your browser | ${SITE_NAME}`,
  description:
    'A one-tap cricket game with Bhai. Everybody bats the same balls each day, and the top score wears the Orange Cap. Free in your browser. On prize days the best innings share USDT.',
  h1: 'SuperCricket',
  lede: 'Everybody bats the same balls today. Three wickets, every over asks for more, and the top score wears the Orange Cap.',
  sections: [
    {
      heading: 'How it plays',
      body: [
        'Tap as the ball meets the bat. Dead on time is a six. Three wickets end the innings, and every over asks for more runs than the last.',
        'A red ball is a scam. Leave it alone and it counts as a four. Swing at it and you are out, the same as in a deal: never pay first.',
      ],
    },
    {
      heading: 'One table a day',
      body: [
        'The balls change at midnight, India time, and they are the same for everybody. Your best innings of the day stands on the table under the name you choose.',
        'The top of the table wears the Orange Cap until somebody makes more. You can send your innings to a friend, who bats the same balls to beat it.',
      ],
    },
    {
      heading: 'India’s match days',
      body: [
        'On a day India plays, you bat for India or for the side it meets, in that side’s colours. Every innings adds its runs to its side, and the page shows which fans are ahead.',
        'Each match of the season has its own page here, with the day, the city and what the day’s best share.',
      ],
    },
    {
      heading: 'Prize days',
      body: [
        'On some match days the best innings of the day share a prize in USDT. Entering costs nothing: sign in, put your name on the table and bat.',
        'A winner asks for the prize on the game’s page, and it goes to the USDT wallet on their INRP2P account, where it can be sold for rupees like any other USDT. The winners and what was sent are listed for everybody.',
      ],
    },
  ],
  priority: 0.8,
  related: ['/cricket-game-khelo', '/usdt-to-inr', '/usdt-kaise-beche', '/is-inrp2p-safe'],
  game: true,
  faq: [
    {
      question: 'Is SuperCricket free?',
      answer: 'Yes. There is nothing to pay and nothing to download. It opens in your browser, on a phone or a computer.',
    },
    {
      question: 'Do I need an account to play?',
      answer: 'No. Anybody can bat. An account puts your name on the day’s table, and a prize can only go to somebody who is on it.',
    },
    {
      question: 'Is there a prize every day?',
      answer: 'No. A prize is shared only on the prize days this page names. On every other day the top score wears the Orange Cap.',
    },
    {
      question: 'How are the scores checked?',
      answer: 'An innings is sent as its taps and counted again on the server. An innings no hand could have played does not count, and the top of a prize day is checked before anything is sent.',
    },
    {
      question: 'Can I play it in Telegram?',
      answer: 'Yes. Open the INRP2P bot and send it the word play. You can put the game in a chat with friends, and the chat keeps its own high scores.',
    },
    {
      question: 'How do I turn a USDT prize into rupees?',
      answer: 'Sell it on INRP2P. Your USDT waits in escrow, a reviewed trader pays your bank account, and the USDT is released only when you confirm the rupees arrived.',
    },
    {
      question: 'Why does an exchange have a cricket game?',
      answer: 'INRP2P is where people in India buy and sell USDT, with the USDT held in escrow until the rupees are in the bank. A deal has waits, and SuperCricket began as something to do in them.',
    },
  ],
};

const GAME_HINGLISH: SitePage = {
  path: '/cricket-game-khelo',
  title: `Cricket game khelo, USDT jeeto: free, bina download | ${SITE_NAME}`,
  description:
    'SuperCricket ek tap ka cricket game hai, seedha browser me. Roz sabke liye wahi balls, top score ko Orange Cap. Khelna free hai, aur prize days par din ki best innings USDT share karti hain.',
  h1: 'Cricket game khelo, USDT jeeto',
  lede: 'SuperCricket free hai aur browser me khulta hai, bina download. India ke match ke din apni team ke liye batting karo. Prize days par din ki best innings USDT share karti hain.',
  sections: [
    {
      heading: 'Kaise khelte hain',
      body: [
        'Jab ball bat tak aaye, tap karo. Sahi time par tap kiya to six. Teen wicket gire to innings khatam, aur har over pichhle se zyada runs maangta hai.',
        'Laal ball scam hai. Use chhod do to chaar runs milte hain. Us par bat ghumaya to out, bilkul deal ki tarah: pehle paise kabhi mat bhejo.',
      ],
    },
    {
      heading: 'Roz ka table',
      body: [
        'Balls raat baarah baje, India time, badalti hain, aur sabke liye same hoti hain. Din ki aapki best innings table par aapke chune hue naam se rehti hai.',
        'Table ka top Orange Cap pehenta hai, jab tak koi us se zyada na bana le. Apni innings dost ko bhejo, wo wahi balls khel kar use todne ki koshish karega.',
      ],
    },
    {
      heading: 'India ke match ke din',
      body: [
        'Jis din India khelta hai, aap India ke liye ya saamne wali team ke liye batting karte ho, usi team ke rang me. Har innings ke runs apni team me judte hain, aur page dikhata hai kiske fans aage hain.',
      ],
    },
    {
      heading: 'Prize kaise milta hai',
      body: [
        'Har din prize nahi hota. Sirf prize days par din ki best innings USDT share karti hain. Khelna free hai: sign in karo, table par apna naam rakho aur batting karo.',
        'Jeetne wala game ke page par apna prize maangta hai, aur wo uske INRP2P account ke USDT wallet me jaata hai. Kaun jeeta aur kya bheja gaya, sabko dikhta hai.',
        'Jeeta hua USDT yahin INRP2P par rupees me bech sakte ho, kisi bhi USDT ki tarah.',
      ],
    },
  ],
  priority: 0.7,
  related: ['/supercricket', '/usdt-kaise-beche', '/usdt-kaise-kharide', '/usdt-to-inr'],
  led: 'KHELO',
  lang: 'hi-Latn',
  game: true,
  faq: [
    {
      question: 'Kya ye cricket game free hai?',
      answer: 'Haan. Kuch pay nahi karna aur kuch download nahi karna. Game phone ya computer ke browser me khulta hai.',
    },
    {
      question: 'Kya game khel kar paise milte hain?',
      answer: 'Sirf prize days par, aur sirf din ki best innings ko. Prize USDT me milta hai. Baaki dino me top score ko Orange Cap milta hai, paise nahi.',
    },
    {
      question: 'Kya account banana zaroori hai?',
      answer: 'Khelne ke liye nahi. Table par naam aur prize ke liye account chahiye, kyunki prize usi ko jaata hai jo table par hai.',
    },
    {
      question: 'Prize ka USDT rupees me kaise badle?',
      answer: 'INRP2P par bech do. USDT escrow me rehta hai, trader aapke bank me rupees bhejta hai, aur aapke confirm karne par hi USDT release hota hai.',
    },
    {
      question: 'Kya Telegram me khel sakte hain?',
      answer: 'Haan. INRP2P ka bot kholo aur use play likh kar bhejo. Game dosto ke chat me bhi daal sakte ho, aur chat apna high score rakhta hai.',
    },
  ],
};

/** The languages a guide is written in (`SitePage.lang`), as what stands around its words is kept. */
export type GuideLang = 'en' | 'hi-Latn';

/** What stands around any guide's own words, in its language: the line over the keys, the keys, the way in, the last headings. */
export interface GuideFrame {
  readonly offer: string;
  /** The keys of `ACTIONS`, in its order. */
  readonly keys: readonly [string, string, string];
  readonly requirement: string;
  readonly open: string;
  readonly faq: string;
  readonly more: string;
  /** What the strip at the foot of a phone's screen is, for whoever hears the page. */
  readonly bar: string;
  /** Whose words a guide is, and the way to who they are. */
  readonly by: { readonly line: string; readonly who: string };
}

export const GUIDE_FRAME: Readonly<Record<GuideLang, GuideFrame>> = {
  en: {
    offer: OFFER,
    keys: [ACTIONS[0]!.label, ACTIONS[1]!.label, ACTIONS[2]!.label],
    requirement: ONBOARDING.requirement,
    open: ONBOARDING.label,
    faq: 'Questions people ask',
    more: 'More guides',
    bar: 'Your deal',
    by: { line: 'Written by INRP2P, which holds the escrow on the deals described here.', who: 'Who runs INRP2P' },
  },
  'hi-Latn': {
    offer: 'P2P aur OTC, har deal par escrow',
    keys: ['USDT becho', 'USDT kharido', 'Firm price lo'],
    requirement: 'Deal ke liye account chahiye, jisme aapka bank account aur wallet ek baar add hote hain. Account aap khud kholte ho, apne email se.',
    open: 'Account kholo',
    faq: 'Log ye poochte hain',
    more: 'Aur padho',
    bar: 'Aapki deal',
    by: { line: 'Ye page INRP2P ne likha hai. In deals ka escrow bhi INRP2P hi rakhta hai.', who: 'INRP2P kaun chalata hai' },
  },
};

/** What a rate page prints around the market's figures. */
export interface RateLabels {
  /** On the slip: over the figure, under it, both sides, and whose rate it is. */
  readonly title: string;
  readonly per: Readonly<Record<Direction, string>>;
  readonly sell: string;
  readonly buy: string;
  readonly note: string;
  /** The slip's sum: an amount typed, what it comes to, and the key that asks for that very deal. */
  readonly sum: Readonly<Record<Direction, { readonly give: string; readonly get: string; readonly go: string }>>;
  /** Common amounts at the market's rate. */
  readonly table: Readonly<Record<Direction, { readonly title: string; readonly from: string; readonly to: string }>> & { readonly note: string };
  /** What the dollar's rate leaves out (`SitePage.today`). */
  readonly gap: { readonly title: string; readonly more: string; readonly dollar: string; readonly india: string; readonly note: string };
  /** The last days (`SitePage.today`). */
  readonly days: { readonly title: string; readonly caption: string; readonly day: string; readonly rate: string; readonly change: string; readonly soFar: string; readonly note: string };
}

export const RATE_LABELS: Readonly<Record<GuideLang, RateLabels>> = {
  en: {
    title: 'USDT/INR market rate now',
    per: { SELL_USDT: 'per USDT when you sell', BUY_USDT: 'per USDT when you buy' },
    sell: 'You sell',
    buy: 'You buy',
    note: 'The market’s rate. Your firm price comes with your quote.',
    sum: {
      SELL_USDT: { give: 'You sell', get: 'You get about', go: 'Sell {amount} USDT' },
      BUY_USDT: { give: 'You pay', get: 'You get about', go: 'Buy USDT for ₹{amount}' },
    },
    table: {
      SELL_USDT: { title: 'USDT to INR at the market rate now', from: 'You sell', to: 'You receive about' },
      BUY_USDT: { title: 'INR to USDT at the market rate now', from: 'You pay', to: 'You receive about' },
      note: 'At the market’s rate when this page was opened. Your firm price, for your whole amount, comes with your quote, with the network fee on its own line.',
    },
    gap: {
      title: 'What most converters leave out',
      more: 'more on {sample} at India’s rate',
      dollar: 'At the dollar’s rate',
      india: 'At India’s rate',
      note: 'India’s rate is the P2P market’s, {when}. The dollar’s is the European Central Bank’s, {dollarDay}.',
    },
    days: {
      title: 'USDT to INR, day by day',
      caption: 'Each day’s average, in India’s time',
      day: 'Day',
      rate: '1 USDT',
      change: 'From the day before',
      soFar: 'so far',
      note: 'The middle of the buy and sell rates. Every recorded day, with the dollar beside it:',
    },
  },
  'hi-Latn': {
    title: 'USDT ka market rate abhi',
    per: { SELL_USDT: 'har USDT par, jab aap becho', BUY_USDT: 'har USDT par, jab aap kharido' },
    sell: 'Bechne ka',
    buy: 'Kharidne ka',
    note: 'Ye market ka rate hai. Aapka firm rate quote ke saath aata hai.',
    sum: {
      SELL_USDT: { give: 'Aap bechte ho', get: 'Milenge lagbhag', go: '{amount} USDT becho' },
      BUY_USDT: { give: 'Aap dete ho', get: 'Milega lagbhag', go: '₹{amount} ka USDT kharido' },
    },
    table: {
      SELL_USDT: { title: 'USDT ke kitne rupees, abhi ke rate par', from: 'Aap bechte ho', to: 'Milenge lagbhag' },
      BUY_USDT: { title: 'Rupees ka kitna USDT, abhi ke rate par', from: 'Aap dete ho', to: 'Milega lagbhag' },
      note: 'Page khulte waqt ke market rate par. Poore amount ka firm rate quote ke saath aata hai, network fee alag line par.',
    },
    gap: {
      title: 'Jo zyadatar converter nahi batate',
      more: 'zyada, {sample} par, India ke rate se',
      dollar: 'Dollar ke rate par',
      india: 'India ke rate par',
      note: 'India ka rate P2P market ka hai, {when}. Dollar ka rate European Central Bank ka hai, {dollarDay}.',
    },
    days: {
      title: 'Pichhle dino ka USDT rate',
      caption: 'Har din ka average, India ke time se',
      day: 'Din',
      rate: '1 USDT',
      change: 'Ek din pehle se',
      soFar: 'ab tak',
      note: 'Bechne aur kharidne ke rate ka beech. Har din ka rate, dollar ke saath:',
    },
  },
};

/**
 * What `/about` prints beside its article: the three sides of a deal, which INRP2P's mark draws; whoever answers for
 * INRP2P, each stamped as what they are; and every account that is ours.
 *
 * **A person is in `answers` under their own name, with their own photograph and their say-so.** A drawn or generated face
 * is Bhai's alone, and he is stamped a robot: this list is what somebody reads before they trust us with money, and Google
 * counts a made-up profile as deception (its guide to people-first content, "Who created the content").
 */
export const ABOUT_WORDS = {
  sides: {
    title: 'A deal has three sides',
    sub: 'Our mark is that deal: three sides around one rupee.',
    bhai: { who: 'Bhai', what: 'Opens the escrow, keeps the time and answers you. He works for INRP2P.' },
    you: { who: 'You', what: 'Name the amount. Nothing starts until you say yes to a price.' },
    other: { who: 'The other side', what: 'A trader INRP2P has reviewed, or another client like you.' },
  },
  answers: {
    title: 'Who answers you',
    arjun: {
      name: 'Arjun',
      stamp: 'Person',
      role: 'Director',
      city: 'Bengaluru, India',
      note: 'Director of INRP2P. Based in Bengaluru, India.',
      photo: 'Arjun, director of INRP2P',
    },
    bhai: { name: 'Bhai', stamp: 'Robot', note: 'At the window, and inside your deal. He never asks for a code, a password or a key.' },
    ceo: { name: 'The CEO', stamp: 'Person', note: 'In charge of INRP2P. Reads and answers on Telegram.' },
  },
  accounts: {
    title: 'Accounts that are ours',
    sub: 'Open them from here, not from a message somebody sent you.',
    bot: { label: 'Codes and alerts, a bot', note: 'Signs you in and tells you when it is your move' },
    unsure: {
      title: 'Not on this list?',
      body: 'Ask the CEO before you send anything. Nobody from INRP2P asks for a password, a sign-in code, or USDT sent to any address but the one this site shows you.',
    },
  },
  /** The slip out of the window: somebody who opens this page wants a person first. */
  slip: { title: 'Talk to a person', key: 'Message the CEO', deal: 'Or start with a deal' },
} as const;

export const GUIDES = {
  /** The premium page's figures: their labels, the day-by-day table, and how to cite them. */
  premium: {
    now: 'Premium on P2P now',
    /** The same line while the P2P market cannot be read: the premium there is, is then the exchanges'. */
    nowExchanges: 'Premium on exchanges now',
    over: 'over the dollar',
    title: 'USDT in India against the dollar',
    /** India's two markets and the dollar, as the three rows of prices name them, and what stands over their columns. */
    p2p: 'On P2P',
    exchanges: 'On Indian exchanges',
    dollar: 'The dollar',
    dollarNote: 'ECB reference',
    price: '1 USDT',
    /** What the difference comes to for somebody selling. */
    overExchanges: 'P2P over the exchanges',
    overDollar: 'P2P over the dollar',
    overNote: 'On a thousand USDT',
    chart: 'Over the dollar, day by day',
    market: 'Market',
    since: 'since',
    high: 'Highest',
    low: 'Lowest',
    table: { caption: 'Each day’s average, in India’s time', day: 'Day', p2p: 'P2P', exchanges: 'Exchanges', dollar: 'Dollar', today: 'so far' },
    note: 'These are the markets’ prices, not INRP2P’s. The dollar is the European Central Bank’s reference rate published for that day.',
    cite: 'Free to use with a link to this page, under',
    /** The licence's name as the page links it (PREMIUM_LICENSE_URL); its version lives in the link, not in the copy. */
    license: 'Creative Commons Attribution',
    csv: 'Download the days as CSV',
    sell: 'Sell USDT at the P2P rate',
    /** The dataset's own name and description in the page's structured data: what it measures, without the pitch. */
    dataset: {
      name: 'India USDT premium over the US dollar, on P2P and on exchanges',
      description:
        'USDT’s rupee price in India against the US dollar’s, live and day by day, on India’s P2P market and on its exchanges: each market’s rate for USDT over the European Central Bank’s reference rate for the dollar.',
    },
    /** How it is measured, in one sentence, for the dataset's structured data. */
    method:
      'Each day’s average, in India’s time, of the middle of the buy and sell rates for USDT on two markets, over the European Central Bank’s reference rate for the dollar in rupees published for that day: India’s P2P market (Binance P2P, by UPI) and the order books of two of India’s largest rupee exchanges (WazirX and CoinDCX).',
  },
  /** A trader's guide: the way to the earnings example on the trader page, and what applying takes. */
  trader: { earn: 'See what your USDT earns', bar: 'Earn {margin} on every USDT you sell', note: 'Apply with your email. INRP2P reviews every trader before a first deal.' },
} as const;

/**
 * The amounts a rate guide's table converts at the market's rate: USDT when selling, rupees when buying — the amounts
 * people search for ("100 USDT to INR"). Amounts of the example, not of anybody's deals; the rupees beside them are the
 * market's reference at the moment the page was opened.
 */
export const RATE_TABLE: Readonly<Record<Direction, readonly number[]>> = {
  SELL_USDT: [1, 10, 50, 100, 500, 1_000, 5_000, 10_000],
  BUY_USDT: [1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 500_000, 1_000_000],
};

/**
 * The public site's routes, in sitemap order: PRODUCT §7.4's six, then the guides written for what people in India search
 * before a deal — a frozen account, the scams, whether INRP2P is safe — and the trader's way in. Nothing else is published
 * on the public host.
 */
export const SITE_PAGES: readonly SitePage[] = [
  HOME,
  USDT_TO_INR,
  INR_TO_USDT,
  RATE_HINGLISH,
  PREMIUM,
  SELL_IN_INDIA,
  BUY_IN_INDIA,
  SELL_HINGLISH,
  BUY_HINGLISH,
  BANK_FREEZE,
  SCAMS,
  IS_IT_SAFE,
  ABOUT,
  OTC_INDIA,
  MERCHANT,
  GAME,
  GAME_HINGLISH,
];

/** The site's guides, as the foot of every page lists them: every page but the home page and the one about INRP2P. */
export const GUIDE_PAGES: readonly SitePage[] = SITE_PAGES.filter((p) => p.path !== '/' && !p.about);

/** Who runs INRP2P, which every guide and every foot leads to. */
export const ABOUT_PATH = ABOUT.path;

/** SuperCricket's public page (ADR 0051), which every match's page is under. */
export const GAME_PAGE_PATH = GAME.path;

export const SITE_PATHS: readonly string[] = SITE_PAGES.map((p) => p.path);

export const pageForPath = (path: string): SitePage | undefined => SITE_PAGES.find((p) => p.path === path);

/** The footer's one honest sentence about what this site is and is not. */
export const FOOTER_NOTE =
  'INRP2P Exchange holds the USDT in escrow on every deal between its clients and reviewed traders. Nothing on this site is an offer, a price or advice: the rates shown here are the market’s, and a price exists only in a quote issued for a specific deal.';

// The page-not-found's and the error page's words live in their own module, so the error page — drawn in the browser,
// under every page — carries a few sentences, not the whole site's copy.
export { NOT_FOUND, SERVER_ERROR } from './errors.ts';
