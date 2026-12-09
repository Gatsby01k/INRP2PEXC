import { INDIA_MATCH_DAYS } from './match-days.ts';
import { GAME_PAGE_PATH, SITE_NAME, type SitePage } from './site.ts';

/**
 * A page for every match India plays this season (ADR 0051), under SuperCricket's public page: the match, its day and
 * city, the game to bat it yourself, and — on the day and after — how each side's fans batted.
 *
 * The pages are made from the fixtures (`match-days.ts`), so a match cannot be listed without being in the season's
 * list, and the words are templates filled from that list and the prize list. Nothing here is a live score, and every
 * page says so.
 */
export interface MatchPage {
  /** The last part of the address: `india-vs-sri-lanka-1st-odi-delhi-2026`. */
  readonly slug: string;
  readonly path: string;
  /** The side India meets, as the fixtures name it. */
  readonly rival: string;
  /** The match as a scoreboard names it, without a Test's day: "1st ODI", "2nd Test". */
  readonly match: string;
  readonly city: string;
  /** Its India calendar days, in order: one, or a Test's five. */
  readonly days: readonly string[];
}

const slugOf = (words: string): string => words.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const dayAfter = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The season's matches, in the order they are played. A Test's days are one match. */
export const MATCH_PAGES: readonly MatchPage[] = (() => {
  const pages: { slug: string; path: string; rival: string; match: string; city: string; days: string[] }[] = [];
  for (const fixture of INDIA_MATCH_DAYS) {
    const match = fixture.match.replace(/, day \d+$/, '');
    const last = pages.at(-1);
    if (last && last.rival === fixture.rival && last.match === match && last.city === fixture.city && dayAfter(last.days.at(-1)!) === fixture.date) {
      last.days.push(fixture.date);
      continue;
    }
    const slug = slugOf(`india vs ${fixture.rival} ${match} ${fixture.city} ${fixture.date.slice(0, 4)}`);
    pages.push({ slug, path: `${GAME_PAGE_PATH}/${slug}`, rival: fixture.rival, match, city: fixture.city, days: [fixture.date] });
  }
  return pages;
})();

const BY_PATH: ReadonlyMap<string, MatchPage> = new Map(MATCH_PAGES.map((p) => [p.path, p]));

/** The match a public path is the page of, if it is one. */
export const matchPageForPath = (path: string): MatchPage | undefined => BY_PATH.get(path);
export const matchPageForSlug = (slug: string): MatchPage | undefined => BY_PATH.get(`${GAME_PAGE_PATH}/${slug}`);
export const isMatchPagePath = (path: string): boolean => BY_PATH.has(path);

/** Where a match stands on an India day: still to come, being played, or over. */
export type MatchStatus = 'AHEAD' | 'TODAY' | 'OVER';
export const matchStatus = (page: MatchPage, today: string): MatchStatus => (today < page.days[0]! ? 'AHEAD' : today > page.days.at(-1)! ? 'OVER' : 'TODAY');

/** The match being played on an India day, or the next one to come; null once the season's list is played out. */
export function matchPageNear(today: string): MatchPage | null {
  return MATCH_PAGES.find((p) => p.days.at(-1)! >= today) ?? null;
}

/**
 * How many days before its first day a match's page asks to be indexed, and is listed in the sitemap. Until then it is the
 * season's template with the names filled in — the same words as every other match still to come, which Search Console
 * files as pages it saw and left out — and a young site that offers a dozen of those teaches a search engine to read the
 * rest of it the same way. From a week out the page is what someone searching that match that week is looking for, and
 * after the match it holds how each side's fans batted that day. The page itself is there all along: the game's page lists
 * the whole season, and a link to any match works whenever it is shared.
 */
export const MATCH_INDEX_LEAD_DAYS = 7;

/** Whether a match's page asks to be indexed on an India day (`MATCH_INDEX_LEAD_DAYS`). */
export function matchIndexable(page: MatchPage, today: string): boolean {
  if (matchStatus(page, today) !== 'AHEAD') return true;
  return Date.parse(`${page.days[0]!}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`) <= MATCH_INDEX_LEAD_DAYS * 86_400_000;
}

/** What a match's page offers to read next: the game's two pages, then the rupees a prize is sold for. */
const MATCH_RELATED: readonly string[] = [GAME_PAGE_PATH, '/cricket-game-khelo', '/usdt-to-inr', '/usdt-kaise-beche'];

/** The matches of the same series: the same side, one after another in the season. */
export function seriesOf(page: MatchPage): readonly MatchPage[] {
  const at = MATCH_PAGES.indexOf(page);
  let from = at;
  let to = at;
  while (from > 0 && MATCH_PAGES[from - 1]!.rival === page.rival) from -= 1;
  while (to < MATCH_PAGES.length - 1 && MATCH_PAGES[to + 1]!.rival === page.rival) to += 1;
  return MATCH_PAGES.slice(from, to + 1);
}

/**
 * The words of the game's public pages that are not a guide's sections: the stage, the table, a match's page. The copy
 * guard reads them. A figure never stands in them: `{rival}`, `{match}`, `{city}` and `{when}` are the fixture's,
 * `{places}` and `{usdt}` the prize list's, `{rupees}` the market's rate at the moment the page was opened.
 */
export const CRICKET = {
  chip: { today: 'Today’s balls', match: 'Match day', ahead: 'Coming up', over: 'Played' },
  soft: 'with Bhai',
  play: 'Play today’s balls',
  playFor: 'Bat for',
  fine: 'Free to play. Sign in to put your name on the table.',
  notLive: 'Not the live score: a game you play.',
  /** The next match on the game's page, and the way to its page. */
  next: { label: 'Next match', playing: 'Today’s match', today: 'Today', played: 'Played', go: 'The match’s page' },
  prize: {
    today: 'Today’s top {places} share {usdt} USDT.',
    ahead: '{when}: the top {places} share {usdt} USDT.',
    over: 'The day’s top {places} shared {usdt} USDT.',
    free: 'Free to play.',
    how: 'How it’s paid',
    rupees: '{usdt} USDT is about {rupees} at the market’s rate now.',
    sell: 'How USDT becomes rupees',
  },
  table: {
    today: 'Today’s table',
    day: 'The table of {when}',
    batters: { one: 'batter', many: 'batters' },
    empty: 'Nobody is on today’s table yet. The cap goes to the first name on it.',
    emptyDay: 'Nobody put a name on the table that day.',
    columns: { place: '#', batter: 'Batter', runs: 'Runs' },
    foot: 'New balls at midnight, India time.',
    name: 'Sign in to put your name here',
  },
  fans: { today: 'Fans’ runs today', day: 'Fans’ runs on the day', match: 'Fans’ runs over the match', sub: 'Every innings adds its runs to the side it was batted for.' },
  caps: { title: 'The Orange Cap, day by day', none: 'Nobody', yesterday: 'Yesterday’s cap' },
  /** The way to the game in Telegram, where a chat keeps its own table. */
  telegram: { title: 'Play it in Telegram', sub: 'Send the game to a chat or a group: it keeps its own table there.', go: 'Open the bot' },
  series: { title: 'The series', all: 'Every match of the season' },
  /** A match's page. `{when}` is "on Sun 13 Dec", "from Thu 21 Jan" or "today", as the fixture and the day have it. */
  match: {
    title: 'India vs {rival}, {match}: play it yourself, free',
    h1: 'India v {rival}',
    h1Soft: '{match} · {city}',
    description: {
      AHEAD: 'India play {rival} in the {match} in {city} {when}. Bat the day’s balls for India or {rival} in SuperCricket, a free one-tap cricket game in your browser.',
      TODAY: 'India play {rival} in the {match} in {city} today. Bat today’s balls for India or {rival} in SuperCricket, a free one-tap cricket game in your browser.',
      OVER: 'India played {rival} in the {match} in {city} {when}. How each side’s fans batted that day in SuperCricket, and who wore the Orange Cap.',
    },
    prize: ' The day’s top {places} share {usdt} USDT.',
    lede: {
      AHEAD: 'India play {rival} in {city} {when}. On the day you bat for India or for {rival}, and every innings adds its runs to its side. Until then, today’s balls are waiting.',
      TODAY: 'It’s match day. Bat for India or for {rival}: every innings adds its runs to its side, and the top score wears the Orange Cap.',
      OVER: 'India played {rival} in {city} {when}. This is how each side’s fans batted. Today’s balls are waiting.',
    },
    sections: [
      {
        heading: 'What this page is',
        body: [
          'SuperCricket is a browser game by INRP2P, played on the days India plays. It is not the live score of the match and shows nothing from the ground.',
          'On the day of the match you choose India or {rival}, Bhai wears that side’s colours, and your runs are added to the runs of everybody who batted for the same side.',
        ],
      },
      {
        heading: 'How it plays',
        body: [
          'Tap as the ball meets the bat. Dead on time is a six. Three wickets end the innings, and every over asks for more runs than the last.',
          'Everybody faces the same balls, so the table is fair: your best innings of the day stands under the name you choose.',
        ],
      },
    ],
    prizeSection: {
      heading: 'The prize',
      body: [
        'The best innings of the day, India time, share the prize in USDT. Entering costs nothing: sign in, put your name on the table and bat. One account a person.',
        'A winner asks for the prize on the game’s page, and it goes to the USDT wallet on their INRP2P account. That USDT can be sold for rupees on INRP2P like any other.',
      ],
    },
    faq: [
      {
        question: 'Is this the live score of India v {rival}?',
        answer: 'No. The match is played in {city}. This is SuperCricket, a browser game by INRP2P that you play on the day of the match, for India or for {rival}.',
      },
      {
        question: 'Is it free to play?',
        answer: 'Yes. There is nothing to pay and nothing to download. It opens in your browser, on a phone or a computer.',
      },
      {
        question: 'How do I bat for India or {rival}?',
        answer: 'On the day of the match the game offers the two sides. Choose one, and every innings you play adds its runs to that side’s fans.',
      },
    ],
    prizeFaq: [
      {
        question: 'Who gets the prize?',
        answer: 'The top {places} innings of the day, India time, share {usdt} USDT. Sign in and put your name on the table before you bat. One account a person.',
      },
      {
        question: 'How do I turn the USDT into rupees?',
        answer: 'Sell it on INRP2P. Your USDT waits in escrow, a reviewed trader pays your bank account, and the USDT is released only when you confirm the rupees arrived.',
      },
    ],
  },
  /** Under a game guide's lede (the Hinglish page): the way in, and the next prize day from the prize list. */
  guide: {
    play: { en: 'Play SuperCricket', 'hi-Latn': 'Abhi khelo' },
    sell: { en: 'How to sell USDT', 'hi-Latn': 'USDT kaise beche' },
    note: { en: 'Free to play. It opens in your browser.', 'hi-Latn': 'Khelna free hai. Browser me khulta hai.' },
    nextPrize: { en: 'Next prize day', 'hi-Latn': 'Agla prize day' },
    share: { en: 'the top {places} share {usdt} USDT', 'hi-Latn': 'top {places} me {usdt} USDT' },
  },
} as const;

/** A template with its names filled in. A name nothing was given for is left as written, so a test can find it. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/** What a match's page is filled with, besides the fixture: when it is, and the day's prize if it has one. */
export interface MatchFacts {
  readonly status: MatchStatus;
  /** "on Sun 13 Dec", "from Thu 21 Jan" — as a sentence says the day. */
  readonly when: string;
  readonly prize: { readonly places: number; readonly usdt: number } | null;
}

/** A match's page as the site's pages are described: its title, its words, its sections and its questions. */
export function matchSitePage(page: MatchPage, facts: MatchFacts): SitePage {
  const copy = CRICKET.match;
  const values = { rival: page.rival, match: page.match, city: page.city, when: facts.when, places: facts.prize?.places ?? '', usdt: facts.prize?.usdt ?? '' };
  const say = (text: string): string => fill(text, values);
  // What the day's best share is said while it is still to be won; once the match is over the winners' table says it.
  const prizeToWin = facts.prize && facts.status !== 'OVER';
  return {
    path: page.path,
    title: `${say(copy.title)} | ${SITE_NAME}`,
    description: `${say(copy.description[facts.status])}${prizeToWin ? say(copy.prize) : ''}`,
    h1: say(copy.h1),
    lede: say(copy.lede[facts.status]),
    sections: [...copy.sections, ...(facts.prize ? [copy.prizeSection] : [])].map((s) => ({ heading: say(s.heading), body: s.body.map(say) })),
    priority: facts.status === 'OVER' ? 0.4 : 0.7,
    game: true,
    parent: { path: GAME_PAGE_PATH, name: 'SuperCricket' },
    faq: [...copy.faq, ...(facts.prize ? copy.prizeFaq : [])].map((q) => ({ question: say(q.question), answer: say(q.answer) })),
    related: MATCH_RELATED,
  };
}
