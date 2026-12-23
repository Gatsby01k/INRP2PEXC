import 'server-only';
import { cache } from 'react';
import { type Direction, Rate } from '@inrp2p/kernel';
import type { OpenedMarket } from '../app/(public)/_landing/market.ts';
import type { LiveWords, SitePage } from '../content/site.ts';
import { type MarketReading, marketReading } from './market.ts';
import type { DollarFix } from './premium-math.ts';
import { dollarFixes, marketHistory, premiumReading } from './premium.ts';
import { type Figures, type RateDay, fillFigures, lastDays, premiumFigures, rateFigures, sayFirst } from './rate-figures.ts';

/**
 * How long a page waits for a figure it could do without — the dollar beside the rate, the last days, the premium. Past
 * it the page is drawn, and the figure is left out or comes after it. The market's rate has its own limit (`market.ts`).
 */
const WAIT_MS = 700;

/** How many of the last days a rate page lists; every one there is is on the premium page. */
const DAYS = 7;

/** `work`'s answer, or undefined when it has not come by then. */
export const inTime = <T>(work: Promise<T>): Promise<T | undefined> => Promise.race([work, new Promise<undefined>((resolve) => setTimeout(resolve, WAIT_MS, undefined))]);

/** The rate of a direction as the reading has it, or null. */
export function rateOf(direction: Direction, reading: MarketReading | null): Rate<'REFERENCE'> | null {
  const value = reading?.[direction];
  if (!value) return null;
  try {
    return Rate.parse(value, 'REFERENCE');
  } catch {
    return null;
  }
}

/** What a rate page is drawn from: the market's reading, its own direction's rate, and the figures its words name. */
export interface RateNow {
  readonly reading: MarketReading;
  readonly rate: Rate<'REFERENCE'>;
  readonly figures: Figures;
  /** The reading as the page's islands are handed it, to keep to until the browser is given a later one. */
  readonly opened: OpenedMarket;
}

/** The market for a rate page, once per request; null without a fresh reference, and then the page is its words. */
export const rateNow = cache(async (direction: Direction): Promise<RateNow | null> => {
  const [reading, fixes] = await Promise.all([marketReading(), inTime(dollarFixes())]);
  const rate = rateOf(direction, reading);
  if (!reading || !rate) return null;
  const dollar: DollarFix | null = fixes?.at(-1) ?? null;
  return { reading, rate, figures: rateFigures(direction, rate.micro, reading.at, dollar), opened: { ...reading, at: reading.at.toISOString() } };
});

/** The market's last days for a page that lists them; none when they are not to hand. */
export const recentDays = cache(async (): Promise<readonly RateDay[]> => lastDays((await inTime(marketHistory())) ?? [], DAYS));

/** The premium for the premium page when it is to hand; undefined while it is still being read. */
export const premiumNow = cache(() => inTime(premiumReading()));

async function figuresOf(page: SitePage): Promise<Figures> {
  if (page.rate) return (await rateNow(page.rate))?.figures ?? {};
  if (page.premium) return premiumFigures((await premiumNow())?.now ?? null);
  return {};
}

/** The questions answered with a figure first, then the page's own, without the ones the first already answer. */
function questionsWith(live: LiveWords, figures: Figures, own: SitePage['faq'] = []): NonNullable<SitePage['faq']> {
  const answered = live.faq.flatMap(({ question, answer }) => {
    const asked = fillFigures(question, figures);
    const said = sayFirst(answer, figures, '');
    return asked && said ? [{ question: asked, answer: said }] : [];
  });
  return [...answered, ...own.filter((q) => !answered.some((a) => a.question === q.question))];
}

/**
 * A page as it is said right now: its live words with the market's figures in place, wherever they are known. Its title,
 * its description, its first line and its questions are all read from here, so what a search result shows, what the page
 * says and what is marked up for an assistant is one text. A page with no live words is itself.
 */
export const livePage = cache(async (page: SitePage): Promise<SitePage> => {
  const { live } = page;
  if (!live) return page;
  const figures = await figuresOf(page);
  return {
    ...page,
    title: sayFirst(live.title, figures, page.title),
    description: sayFirst(live.description, figures, page.description),
    lede: sayFirst(live.lede, figures, page.lede),
    faq: questionsWith(live, figures, page.faq),
  };
});
