import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { draftFor } from '@inrp2p/notifications';
import { RECEIPT_SNAPSHOT_VERSION, type ReceiptSnapshot, receiptHtml } from '@inrp2p/reporting';
import type { NotificationKind } from '@inrp2p/db';
import {
  ABOUT_PATH, ABOUT_WORDS, ACTIONS, APP_GET, FOOTER, FOOTER_NOTE, NAV, NOT_FOUND, OFFER, ONBOARDING, OWN_ACCOUNTS, OWN_DESK, SERVER_ERROR, GUIDES, GUIDE_FRAME, GUIDE_PAGES, RATE_LABELS, SITE_NAME, SITE_PAGES, SITE_PATHS, SOCIAL, TAGLINE, TELEGRAM, TRADER_ENTRY, TRADER_TERMS, WORKSPACE_ENTRY, plainTerms, withTerms,
} from '../src/content/site.ts';
import { SERVER_ERROR_WORDS } from '../src/content/errors.ts';
import { ALERT_WORDS } from '../src/content/window/alert.ts';
import { HOME_WORDS } from '../src/content/window/home.ts';
import { SHUT_WORDS } from '../src/content/window/shut.ts';
import { TRADERS_PAGE } from '../src/content/traders.ts';
import { CRICKET } from '../src/content/cricket.ts';
import { PARTNERS_PAGE } from '../src/content/partners.ts';
import { PREMIUM_FIGURES, RATE_FIGURES, fillFigures, premiumFigures, rateFigures, sayFirst } from '../src/server/rate-figures.ts';

/**
 * The copy review, as a test (D-07, PRODUCT §7.4, launch checklist).
 *
 * Two rules, and both of them exist because the alternative is a promise this business cannot keep.
 *
 * **No regulatory claim.** Until India counsel has confirmed what may be said (D-07), nothing client-facing
 * claims a registration, a licence, an approval or a compliance status. This is not a wording preference: an
 * unlicensed claim of a licence is the kind of sentence that ends a company. A human review catches it on the
 * day it is written and misses it the day someone edits a paragraph in a hurry, which is why it is a test.
 *
 * **No invented figure.** The public site has no data behind it, so any number in it would be one somebody made
 * up — volumes, rates, settlement times, customer counts, reviews. Describing a mechanism is allowed and is
 * most of what the site does; claiming a speed or a size is not. Receipts and notifications are exempt from
 * this second rule and only this second rule, because their numbers come from the trade they describe.
 */

/** Phrases that assert standing with an authority. `registered` alone is not one — destinations are registered. */
const REGULATORY = [
  /\bregulated\b/i,
  /\bregulator\b/i,
  /\blicen[sc]ed?\b/i,
  /\bregistered (with|as|under|by)\b/i,
  /\bauthoris?z?ed by\b/i,
  /\bapproved by\b/i,
  /\bgovernment[- ]approved\b/i,
  /\bcomplian(t|ce)\b/i,
  /\bFIU\b/,
  /\bPMLA\b/,
  /\bRBI\b/,
  /\bSEBI\b/,
  /\bVDA\b/,
  /\bKYC[- ]verified\b/i,
  /\bfully vetted\b/i,
  /\blegal tender\b/i,
  // The same claims in the home page's other two languages (DECISIONS D-47).
  /लाइसेंस|रजिस्टर्ड|पंजीकृत|मान्यता प्राप्त|सरकार|आरबीआई|रिज़र्व बैंक/,
  /\b(sarkar|sarkari|manyata)\b/i,
];

/** Claims that need a number behind them, and claims that are a number. */
const FABRICATED = [
  /\b\d+(\.\d+)?\s*%/,
  /₹\s*\d/,
  /\$\s*\d/,
  /\b\d[\d,]*\s*(crore|lakh|million|billion|users?|clients?|trades?|customers?)\b/i,
  /\b(24\/7|24x7)\b/i,
  /\binstant(ly|aneous)?\b/i,
  /\bwithin (a few )?(seconds?|minutes?|hours?)\b/i,
  /\bsame[- ]day\b/i,
  /\bnext[- ]day\b/i,
  /\b(fastest|quickest|cheapest|lowest|best|highest)\s+(rate|rates|price|prices|fee|fees|spread|spreads)\b/i,
  /\bguarantee[sd]?\b/i,
  /\bno fees?\b/i,
  /\bzero fees?\b/i,
  /\b(thousands|millions|hundreds) of\b/i,
  /\btrusted by\b/i,
  /\b\d+\s*(star|stars|reviews?|ratings?)\b/i,
  /गारंटी|तुरंत|फ़ौरन|झटपट|सबसे (अच्छा|सस्ता|तेज़)|लाखों|हज़ारों|करोड़ों/,
  /\b(turant|fauran|jhatpat|sabse (accha|sasta|tez)|lakhon|hazaaron)\b/i,
];

/**
 * Digits that are part of a name rather than a claim — the network's, the product's, peer-to-peer's own short form, and
 * the unit a price is given for ("You sell 1 USDT"). Everything else in site copy must be spelled out.
 */
const ALLOWED_DIGIT_TOKENS = [/TRC20/g, /INRP2P/g, /TRON/g, /\bP2P\b/g, /\b1 USDT\b/g];

/**
 * Every string inside a structure of copy, each named by its path. Keys that hold identifiers rather than words —
 * a station's key, where a line belongs, the shape a masked figure is drawn in, the client app path an action
 * leads to, the section a question points to — are not copy and are skipped; everything else is read, so a string
 * added anywhere in the structure is read with it.
 */
const IDENTIFIER_KEYS = new Set(['key', 'at', 'kind', 'mask', 'appPath', 'anchor', 'path', 'icon', 'from', 'handle', 'network', 'url']);
function copyIn(value: unknown, where: string): { where: string; text: string }[] {
  if (typeof value === 'string') return [{ where, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => copyIn(v, `${where}[${i}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (IDENTIFIER_KEYS.has(k) ? [] : copyIn(v, `${where}.${k}`)));
  }
  return [];
}

/** Every sentence the public site says, in one string, with its source named for the failure message. */
const SITE_COPY: readonly { readonly where: string; readonly text: string }[] = [
  { where: 'SITE_NAME', text: SITE_NAME },
  { where: 'OFFER', text: OFFER },
  // The home page, in each of its three languages (`content/window/home.ts`).
  ...copyIn(HOME_WORDS, 'HOME_WORDS'),
  // The line under its key, and under the key of every page with the rate (`content/window/alert.ts`).
  ...copyIn(ALERT_WORDS, 'ALERT_WORDS'),
  ...NAV.map((n) => ({ where: `NAV ${n.label}`, text: n.label })),
  { where: 'WORKSPACE_ENTRY', text: WORKSPACE_ENTRY.label },
  { where: 'TAGLINE', text: TAGLINE },
  { where: 'FOOTER_NOTE', text: FOOTER_NOTE },
  ...ACTIONS.map((a) => ({ where: `ACTIONS ${a.label}`, text: a.label })),
  ...copyIn(APP_GET, 'APP_GET'),
  ...copyIn(GUIDES, 'GUIDES'),
  // What stands around a guide's own words, in each language a guide is written in.
  ...copyIn(GUIDE_FRAME, 'GUIDE_FRAME'),
  // What the page about INRP2P prints beside its article (DECISIONS D-50).
  ...copyIn(ABOUT_WORDS, 'ABOUT_WORDS'),
  ...copyIn(OWN_DESK, 'OWN_DESK'),
  ...copyIn({ ...NOT_FOUND, guidePaths: [] }, 'NOT_FOUND'),
  ...copyIn(SERVER_ERROR, 'SERVER_ERROR'),
  ...copyIn(SERVER_ERROR_WORDS, 'SERVER_ERROR_WORDS'),
  ...copyIn(SHUT_WORDS, 'SHUT_WORDS'),
  ...copyIn(ONBOARDING, 'ONBOARDING'),
  ...copyIn(TRADER_ENTRY, 'TRADER_ENTRY'),
  ...copyIn(TELEGRAM, 'TELEGRAM'),
  ...copyIn(SOCIAL, 'SOCIAL'),
  ...copyIn(FOOTER, 'FOOTER'),
  // The trader acquisition page, `inrp2p.com/traders`: the same rules, every word of it.
  ...copyIn(TRADERS_PAGE, 'TRADERS_PAGE'),
  // The partner page, `inrp2p.com/partners` (ADR 0052): a commercial page is held to the same words.
  ...copyIn(PARTNERS_PAGE, 'PARTNERS_PAGE'),
  ...SITE_PAGES.flatMap((p) => [
    { where: `${p.path} title`, text: p.title },
    { where: `${p.path} description`, text: p.description },
    { where: `${p.path} h1`, text: p.h1 },
    { where: `${p.path} lede`, text: p.lede },
    ...(p.led ? [{ where: `${p.path} led`, text: p.led }] : []),
    ...(p.faq ?? []).flatMap((q, i) => [
      { where: `${p.path} faq ${i + 1} question`, text: q.question },
      { where: `${p.path} faq ${i + 1} answer`, text: q.answer },
    ]),
    ...p.sections.flatMap((s) => [
      { where: `${p.path} § ${s.heading}`, text: s.heading },
      ...s.body.map((b, i) => ({ where: `${p.path} § ${s.heading} ¶${i + 1}`, text: b })),
    ]),
  ]),
];

/** Every notification a client can receive, drafted with facts that are deliberately unremarkable. */
const KINDS: readonly NotificationKind[] = [
  'QUOTE_SENT', 'QUOTE_EXPIRED', 'REQUEST_DECLINED', 'TRADE_OPENED', 'PAYOUT_CONFIRMED', 'TRADE_COMPLETED',
  'TRADE_CANCELLED', 'DESTINATION_ADDED', 'DESTINATION_ARCHIVED',
];

const NOTIFICATION_COPY = KINDS.map((kind) => {
  const draft = draftFor(kind, {
    quoteRef: 'QT-260920-0001', tradeRef: 'IX-260920-0001', inr: '10200000.00', base: '100000.000000',
    paid: '6000000.00', of: '10200000.00', reason: 'The route is unavailable today.', label: 'HDFC •••• 4321',
    expiresAt: new Date('2026-09-20T09:11:00.000Z'), direction: 'SELL_USDT',
  });
  return { where: `notification ${kind}`, text: `${draft.title} ${draft.body}` };
});

/** The words a receipt prints that do not come from the trade: headings, labels, the issuer's own name. */
const RECEIPT_SNAPSHOT: ReceiptSnapshot = {
  schema: `inrp2p.receipt.v${RECEIPT_SNAPSHOT_VERSION}`,
  tradeRef: 'IX-260920-0001',
  clientName: 'Acme Exports Pvt Ltd',
  direction: 'SELL_USDT',
  base: { amount: '100000.000000', currency: 'USDT' },
  inr: { amount: '10200000.00', currency: 'INR' },
  clientRate: '102.000000',
  network: 'TRON',
  destination: 'HDFC Bank •••• 4321',
  funding: null,
  payments: [{ ref: 'LEG-1', amount: '10200000.00', currency: 'INR', reference: 'HDFCR0001', rail: 'IMPS', confirmedAt: '2026-09-20T09:05:00.000Z' }],
  totalPaid: { amount: '10200000.00', currency: 'INR' },
  acceptedAt: '2026-09-20T08:55:00.000Z',
  completedAt: '2026-09-20T09:11:00.000Z',
  issuer: { name: 'INRP2P Exchange' },
};

const RECEIPT_TEXT = receiptHtml(RECEIPT_SNAPSHOT)
  .slice(receiptHtml(RECEIPT_SNAPSHOT).indexOf('<body'))
  .replace(/<[^>]+>/g, ' ');

/**
 * The guard, held against copy written to fail it.
 *
 * A rule that has only ever been run against text written to satisfy it proves nothing about the rule. These
 * are the sentences a well-meaning person actually writes when asked to make a landing page convincing.
 */
const VIOLATIONS: readonly { readonly text: string; readonly rule: 'regulatory' | 'figure' }[] = [
  { text: 'A fully regulated USDT desk.', rule: 'regulatory' },
  { text: 'We are licensed to operate in India.', rule: 'regulatory' },
  { text: 'Registered with FIU-IND under the PMLA.', rule: 'regulatory' },
  { text: 'Our processes are fully compliant.', rule: 'regulatory' },
  { text: 'Approved by the RBI.', rule: 'regulatory' },
  { text: 'Settlement within minutes, every time.', rule: 'figure' },
  { text: 'Over ₹500 crore settled to date.', rule: 'figure' },
  { text: 'Trusted by thousands of traders.', rule: 'figure' },
  { text: 'The best rates in India, guaranteed.', rule: 'figure' },
  { text: 'Desk open 24/7.', rule: 'figure' },
  { text: 'Instant INR payouts with zero fees.', rule: 'figure' },
  { text: 'Rated 4.9 stars by 1,200 clients.', rule: 'figure' },
  { text: 'INRP2P के पास लाइसेंस है।', rule: 'regulatory' },
  { text: 'Hamare paas sarkari manyata hai.', rule: 'regulatory' },
  { text: 'रुपये तुरंत, गारंटी के साथ।', rule: 'figure' },
  { text: 'Rupaye turant aapke bank mein.', rule: 'figure' },
];

describe('the error page, which imports nothing of the site but its own words', () => {
  it('names the site as the site names itself', () => {
    expect(SERVER_ERROR.brand).toBe(SITE_NAME);
  });
});

describe('the guard itself catches what it is for', () => {
  it.each(VIOLATIONS)('refuses "$text"', ({ text, rule }) => {
    const patterns = rule === 'regulatory' ? REGULATORY : FABRICATED;
    expect(patterns.some((p) => p.test(text)), `no rule matched "${text}"`).toBe(true);
  });

  it('lets the mechanism sentences the site is actually made of through', () => {
    const allowed = [
      'INR is paid to an Indian bank account registered against your client record.',
      'Each sell trade is issued its own TRC20 deposit address.',
      'The quote carries its expiry in it.',
      'Destinations are registered before a trade, not typed during one.',
    ];
    for (const text of allowed) {
      expect([...REGULATORY, ...FABRICATED].some((p) => p.test(text)), `a rule wrongly matched "${text}"`).toBe(false);
    }
  });
});

describe('the public site says nothing it cannot stand behind', () => {
  it.each(SITE_COPY)('$where carries no regulatory claim', ({ text }) => {
    for (const pattern of REGULATORY) expect(text, `matched ${pattern}`).not.toMatch(pattern);
  });

  it.each(SITE_COPY)('$where carries no invented figure', ({ text }) => {
    for (const pattern of FABRICATED) expect(text, `matched ${pattern}`).not.toMatch(pattern);
  });

  it.each(SITE_COPY)('$where contains no bare number at all', ({ where, text }) => {
    // Stronger than the pattern list and much harder to work around: on a site with no data behind it, a digit
    // is either part of a protocol's name or a figure somebody invented.
    let stripped = text;
    for (const token of ALLOWED_DIGIT_TOKENS) stripped = stripped.replaceAll(token, '');
    expect(stripped, `${where} contains a digit`).not.toMatch(/\d/);
  });
});

/**
 * The game's public pages (ADR 0051) are written as templates: the fixture, the prize list and the market fill them in as
 * a page is drawn. The words around the names are held to the same rules as the rest of the site — and a name nothing
 * fills would be printed in braces, so only the names the pages fill may be written.
 */
const CRICKET_COPY = copyIn(CRICKET, 'CRICKET');
const CRICKET_NAMES = ['{rival}', '{match}', '{city}', '{when}', '{places}', '{usdt}', '{rupees}'];

describe('the game’s public pages say nothing they cannot stand behind', () => {
  it.each(CRICKET_COPY)('$where carries no regulatory claim, no invented figure and no bare number', ({ where, text }) => {
    for (const pattern of [...REGULATORY, ...FABRICATED]) expect(text, `matched ${pattern}`).not.toMatch(pattern);
    let stripped = text;
    for (const token of ALLOWED_DIGIT_TOKENS) stripped = stripped.replaceAll(token, '');
    expect(stripped, `${where} contains a digit`).not.toMatch(/\d/);
  });

  it.each(CRICKET_COPY)('$where names only what a page fills in', ({ where, text }) => {
    for (const [token] of text.matchAll(/\{\w+\}/g)) expect(CRICKET_NAMES, where).toContain(token);
  });

  it('says on every match’s page that it is not the live score', () => {
    expect(CRICKET.notLive).toMatch(/not the live score/i);
    expect(CRICKET.match.faq[0].answer).toMatch(/^No\./);
    expect(CRICKET.match.sections[0].body.join(' ')).toMatch(/not the live score/);
  });
});

/**
 * A rate page's words with the market's figures in them (`SitePage.live`), and what it prints around them (RATE_LABELS).
 * They are templates: the figure is the market's own at the moment the page is drawn (`server/rate-figures.ts`), and what
 * is written here is only its name. So the words are held to every rule above, a figure may only be named, and only by a
 * name there is.
 */
const LIVE_COPY = [
  ...copyIn(RATE_LABELS, 'RATE_LABELS').map((c) => ({ ...c, names: [...RATE_FIGURES, 'amount'] as readonly string[] })),
  ...SITE_PAGES.flatMap((p) => copyIn(p.live, `${p.path} live`).map((c) => ({ ...c, names: (p.premium ? PREMIUM_FIGURES : RATE_FIGURES) as readonly string[] }))),
];

describe('the words a market figure is said in', () => {
  it.each(LIVE_COPY)('$where carries no regulatory claim, no invented figure and no bare number', ({ where, text }) => {
    for (const pattern of [...REGULATORY, ...FABRICATED]) expect(text, `matched ${pattern}`).not.toMatch(pattern);
    let stripped = text;
    for (const token of ALLOWED_DIGIT_TOKENS) stripped = stripped.replaceAll(token, '');
    expect(stripped, `${where} contains a digit`).not.toMatch(/\d/);
  });

  it.each(LIVE_COPY)('$where names only figures there are', ({ where, text, names }) => {
    for (const [, name] of text.matchAll(/\{(\w+)\}/g)) expect(names, where).toContain(name);
  });

  it('are on the pages people open for a figure, and stand on the page’s own words when there is none', () => {
    expect(SITE_PAGES.filter((p) => p.live).map((p) => p.path)).toEqual([
      '/usdt-to-inr',
      '/inr-to-usdt',
      '/aaj-ka-usdt-rate',
      '/usdt-premium-india',
      '/sell-usdt-in-india',
      '/buy-usdt-in-india',
    ]);
    expect(SITE_PAGES.filter((p) => p.today).map((p) => p.path)).toEqual(['/usdt-to-inr', '/aaj-ka-usdt-rate']);
    // Every one of them is a page with a figure, and nothing in its own words needs one.
    for (const p of SITE_PAGES.filter((x) => x.live)) {
      expect(Boolean(p.rate ?? p.premium), p.path).toBe(true);
      expect(`${p.title} ${p.description} ${p.lede} ${(p.faq ?? []).map((q) => q.question + q.answer).join(' ')}`, p.path).not.toContain('{');
    }
  });

  it('keep to what a search result shows, with the figures in, whether or not the dollar is known', () => {
    const at = new Date('2026-12-23T18:01:00.000Z');
    const dollar = { date: '2026-12-21', micro: 92_380_000n };
    const figures = [dollar, null].flatMap((d) => [rateFigures('SELL_USDT', 102_230_000n, at, d), rateFigures('BUY_USDT', 102_240_000n, at, d)]);
    const [p2p, exchanges] = [{ micro: 102_235_000n, hundredths: 1067n }, { micro: 98_010_000n, hundredths: 609n }];
    // Both markets of the premium page, and each of them alone.
    const premiums = [{ p2p, exchanges }, { p2p, exchanges: null }, { p2p: null, exchanges }].map((markets) => premiumFigures({ ...markets, dollar, at }));
    for (const p of SITE_PAGES) {
      if (!p.live) continue;
      const known = p.premium ? premiums : figures;
      for (const said of p.live.title.flatMap((t) => known.map((f) => fillFigures(t, f)))) if (said) expect(said.length, said).toBeLessThanOrEqual(70);
      for (const said of p.live.description.flatMap((t) => known.map((f) => fillFigures(t, f)))) {
        if (!said) continue;
        expect(said.length, said).toBeGreaterThanOrEqual(70);
        expect(said.length, said).toBeLessThanOrEqual(200);
      }
      // Whatever a reading leaves out, one of a sentence's versions is said whenever there is a reading at all.
      for (const least of p.premium ? premiums : [rateFigures(p.rate!, 102_230_000n, at, null)]) {
        for (const versions of [p.live.title, p.live.description, p.live.lede, ...p.live.faq.map((q) => q.answer)]) {
          if (versions.length > 0) expect(sayFirst(versions, least, ''), versions.at(-1)).not.toBe('');
        }
      }
    }
  });
});

/**
 * The one exemption from "no figure": the trader programme's terms (TRADER_TERMS). They are stated, so they must be the
 * terms there are — the fee is the fee policy's, held here against the migration that set it — and they reach the page
 * only through their names in the copy, so every sentence around them is still read by the rules above.
 */
describe('the trader programme’s terms', () => {
  it('states INRP2P’s fee as the fee policy sets it', () => {
    // The policy in force after the migrations: the latest row a migration wrote (0060, the owner's decision of 2026-11-30).
    const sql = readFileSync(new URL('../../../packages/db/migrations/0060_platform_fee.sql', import.meta.url), 'utf8');
    const seed = /INSERT INTO fee_policy \(own_deal_bps, network_deal_bps, reason, set_by\)\s*VALUES \((\d+),/.exec(sql);
    expect(Number(seed?.[1])).toBe(TRADER_TERMS.feeBps);
  });

  it('keeps the margin band a band', () => {
    const { low, typical, high } = TRADER_TERMS.margin;
    expect(low).toBeLessThan(typical);
    expect(typical).toBeLessThan(high);
  });

  it.each(SITE_COPY)('$where names only terms there are, and every one is filled', ({ where, text }) => {
    // `{amount}` is the visitor's own: the key names what they typed.
    for (const [token] of text.matchAll(/\{\w+\}/g)) expect(['{margin}', '{fee}', '{rate}', '{amount}'], where).toContain(token);
    expect(withTerms(text)).not.toMatch(/\{(margin|fee)\}/);
  });

  it('keeps an amount and its USDT on one line where it is laid out, and leaves no such space in what is read as data', () => {
    const said = 'On 1,000 USDT that is less. 1 USDT = ₹102.23; USDT to INR.';
    expect(withTerms(said)).toBe('On 1,000\u00a0USDT that is less. 1\u00a0USDT = ₹102.23; USDT to INR.');
    expect(plainTerms(said)).toBe(said);
  });
});

describe('what a client is told', () => {
  it.each(NOTIFICATION_COPY)('$where carries no regulatory claim', ({ text }) => {
    for (const pattern of REGULATORY) expect(text, `matched ${pattern}`).not.toMatch(pattern);
  });

  it('does carry the figures of the trade it describes, which is the point', () => {
    // The exemption is deliberate and narrow: a notification's numbers come from the client's own trade. This
    // asserts the exemption is real, so nobody "fixes" the guard by stripping figures from notifications.
    const completed = NOTIFICATION_COPY.find((c) => c.where.endsWith('TRADE_COMPLETED'));
    expect(completed?.text).toMatch(/\d/);
  });
});

describe('the receipt a client keeps', () => {
  it('claims no standing with any authority', () => {
    for (const pattern of REGULATORY) expect(RECEIPT_TEXT, `matched ${pattern}`).not.toMatch(pattern);
  });

  it('carries the trade\u2019s own figures, which is what a receipt is', () => {
    expect(RECEIPT_TEXT).toContain('HDFCR0001');
    expect(RECEIPT_TEXT).toMatch(/\d/);
  });
});

describe('the pages themselves', () => {
  it('are PRODUCT §7.4’s six routes and the guides written for what people search, each published once', () => {
    expect(SITE_PATHS).toEqual([
      '/',
      '/usdt-to-inr',
      '/inr-to-usdt',
      '/aaj-ka-usdt-rate',
      '/usdt-premium-india',
      '/sell-usdt-in-india',
      '/buy-usdt-in-india',
      '/usdt-kaise-beche',
      '/usdt-kaise-kharide',
      '/p2p-bank-account-freeze',
      '/usdt-p2p-scams',
      '/is-inrp2p-safe',
      // Who runs INRP2P (DECISIONS D-50).
      '/about',
      '/usdt-otc-india',
      '/p2p-merchant-india',
      // SuperCricket's public page and its Hinglish guide (ADR 0051); the season's matches are pages under the first.
      '/supercricket',
      '/cricket-game-khelo',
    ]);
    expect(new Set(SITE_PATHS).size).toBe(SITE_PATHS.length);
  });

  it('print the market rate only where it is searched for, each in the direction its words describe', () => {
    expect(SITE_PAGES.filter((p) => p.rate).map((p) => [p.path, p.rate])).toEqual([
      ['/usdt-to-inr', 'SELL_USDT'],
      ['/inr-to-usdt', 'BUY_USDT'],
      ['/aaj-ka-usdt-rate', 'SELL_USDT'],
      ['/sell-usdt-in-india', 'SELL_USDT'],
      ['/buy-usdt-in-india', 'BUY_USDT'],
      ['/usdt-kaise-beche', 'SELL_USDT'],
      ['/usdt-kaise-kharide', 'BUY_USDT'],
    ]);
  });

  it('say which guides are written in Hinglish, and write nothing else in it', () => {
    expect(SITE_PAGES.filter((p) => p.lang).map((p) => [p.path, p.lang])).toEqual([
      ['/aaj-ka-usdt-rate', 'hi-Latn'],
      ['/usdt-kaise-beche', 'hi-Latn'],
      ['/usdt-kaise-kharide', 'hi-Latn'],
      ['/cricket-game-khelo', 'hi-Latn'],
    ]);
  });

  it('say which pages are about the game: their first action is to play, not to trade', () => {
    expect(SITE_PAGES.filter((p) => p.game).map((p) => p.path)).toEqual(['/supercricket', '/cricket-game-khelo']);
  });

  it('say who runs INRP2P on one page, which is no guide, and stamp a robot as a robot', () => {
    expect(SITE_PAGES.filter((p) => p.about).map((p) => p.path)).toEqual([ABOUT_PATH]);
    expect(GUIDE_PAGES.map((p) => p.path)).toEqual(SITE_PATHS.filter((path) => path !== '/' && path !== ABOUT_PATH));
    // Whoever reads this decides whether to trust us with money: Bhai is never passed off as a person (D-50).
    expect(ABOUT_WORDS.answers.bhai.stamp).toBe('Robot');
    expect(ABOUT_WORDS.answers.ceo.stamp).toBe('Person');
    expect(ABOUT_WORDS.answers.arjun.stamp).toBe('Person');
    // Every guide says whose words it is, in its own language, and leads there.
    for (const frame of Object.values(GUIDE_FRAME)) expect(frame.by.line).toContain('INRP2P');
  });

  it('each say something different from the others', () => {
    // Six near-identical pages is what a search engine calls doorway pages, and what a reader calls padding.
    expect(new Set(SITE_PAGES.map((p) => p.title)).size).toBe(SITE_PAGES.length);
    expect(new Set(SITE_PAGES.map((p) => p.description)).size).toBe(SITE_PAGES.length);
    expect(new Set(SITE_PAGES.map((p) => p.h1)).size).toBe(SITE_PAGES.length);
    expect(new Set(SITE_PAGES.flatMap((p) => p.sections.map((s) => s.body.join(' ')))).size).toBe(SITE_PAGES.flatMap((p) => p.sections).length);
  });

  it('carry a title and description a search result can actually show', () => {
    for (const page of SITE_PAGES) {
      // As a search result shows them: with the trader programme's terms filled in.
      expect(withTerms(page.title).length, `${page.path} title`).toBeLessThanOrEqual(70);
      expect(withTerms(page.description).length, `${page.path} description`).toBeGreaterThanOrEqual(70);
      expect(withTerms(page.description).length, `${page.path} description`).toBeLessThanOrEqual(200);
      // The home page has its own words (HOME_WORDS, read above); every other page is told in its column.
      if (page.path !== '/') expect(page.sections.length, `${page.path} sections`).toBeGreaterThanOrEqual(2);
      expect(page.h1.length).toBeGreaterThan(3);
    }
  });

  it('send every call to action into the client app rather than to a form that cannot work', () => {
    expect(ACTIONS).toHaveLength(3);
    for (const action of ACTIONS) expect(action.appPath.startsWith('/exchange')).toBe(true);
  });

  it('give the home page the slip\u2019s own title as its one h1', () => {
    expect(SITE_PAGES.find((p) => p.path === '/')?.h1).toBe(HOME_WORDS.en.hero.title.sell);
  });

  it('link the masthead only to pages that are published, or to the home page\u2019s own sections', () => {
    // A section link is checked against the rendered page by the e2e suite (public.spec.ts); here, its shape.
    for (const item of NAV) {
      if (item.path.startsWith('/#')) expect(item.path, item.label).toMatch(/^\/#[a-z-]+$/);
      else expect(SITE_PATHS, item.label).toContain(item.path);
    }
  });
});

/**
 * INRP2P's own accounts: Telegram's two channels and the CEO, the exchange's YouTube channel and Bhai's, the LinkedIn
 * page. An address in a footer is one a visitor trusts because the site gave it, so each is held to the network it says
 * it is on, and the name shown under its label is the one in its address.
 */
describe('the accounts the site links to as its own', () => {
  const HOSTS = { telegram: 't.me', youtube: 'www.youtube.com', linkedin: 'www.linkedin.com' } as const;

  it('are every Telegram account, then the two YouTube channels and the LinkedIn page', () => {
    expect(OWN_ACCOUNTS.map((a) => a.url)).toEqual([
      'https://t.me/INRP2P_Exchange',
      'https://t.me/INR_P2P_USDT',
      'https://t.me/INRP2P_CEO',
      'https://www.youtube.com/@INRP2P_Exchange',
      'https://www.youtube.com/@INRP2P_Bhai',
      'https://www.linkedin.com/company/inrp2p/',
    ]);
    expect(OWN_ACCOUNTS.slice(3)).toEqual(SOCIAL.accounts);
  });

  it.each(OWN_ACCOUNTS)('$label is on the network it says, under the name it shows', ({ network, url, handle }) => {
    const address = new URL(url);
    expect(address.protocol).toBe('https:');
    expect(address.host).toBe(HOSTS[network]);
    if (network === 'telegram') expect(address.pathname).toBe(`/${handle.slice(1)}`);
    if (network === 'youtube') expect(address.pathname).toBe(`/${handle}`);
    if (network === 'linkedin') expect(address.pathname).toMatch(/^\/company\/[a-z0-9-]+\/$/);
  });

  it('say whose each one is, in words of their own', () => {
    // Two channels share the handle @INRP2P_Exchange (Telegram's and YouTube's): the labels are what tell them apart.
    expect(new Set(OWN_ACCOUNTS.map((a) => a.label)).size).toBe(OWN_ACCOUNTS.length);
    expect(SOCIAL.accounts.map((a) => a.label)).toEqual(['INRP2P on YouTube', 'Bhai on YouTube', 'INRP2P on LinkedIn']);
  });
});
