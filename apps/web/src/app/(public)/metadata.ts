import type { Metadata } from 'next';
import { SITE_NAME, TAGLINE, type SitePage, plainTerms } from '../../content/site.ts';
import { HOME_WORDS } from '../../content/window/home.ts';
import { livePage } from '../../server/live-page.ts';
import { FINDABLE, publicOrigin } from '../../server/site.ts';
import card from './_landing/og/card.jpg';
import cardAbout from './_landing/og/card-about.jpg';
import cardBuy from './_landing/og/card-buy-usdt-in-india.jpg';
import cardFreeze from './_landing/og/card-p2p-bank-account-freeze.jpg';
import cardInrToUsdt from './_landing/og/card-inr-to-usdt.jpg';
import cardRateHinglish from './_landing/og/card-aaj-ka-usdt-rate.jpg';
import cardMerchant from './_landing/og/card-p2p-merchant-india.jpg';
import cardSafe from './_landing/og/card-is-inrp2p-safe.jpg';
import cardScams from './_landing/og/card-usdt-p2p-scams.jpg';
import cardSell from './_landing/og/card-sell-usdt-in-india.jpg';
import cardOtc from './_landing/og/card-usdt-otc-india.jpg';
import cardUsdtToInr from './_landing/og/card-usdt-to-inr.jpg';
import cardPremium from './_landing/og/card-usdt-premium-india.jpg';
import cardSellHinglish from './_landing/og/card-usdt-kaise-beche.jpg';
import cardBuyHinglish from './_landing/og/card-usdt-kaise-kharide.jpg';
import cardGame from '../supercricket/og/card.jpg';

/** Each page's own card (`pnpm --filter @inrp2p/web og:card`); a page without one shows the home page's. */
const CARDS: Record<string, typeof card> = {
  '/': card,
  '/usdt-to-inr': cardUsdtToInr,
  '/aaj-ka-usdt-rate': cardRateHinglish,
  '/usdt-premium-india': cardPremium,
  '/usdt-kaise-beche': cardSellHinglish,
  '/usdt-kaise-kharide': cardBuyHinglish,
  '/inr-to-usdt': cardInrToUsdt,
  '/sell-usdt-in-india': cardSell,
  '/buy-usdt-in-india': cardBuy,
  '/usdt-otc-india': cardOtc,
  '/p2p-bank-account-freeze': cardFreeze,
  '/usdt-p2p-scams': cardScams,
  '/is-inrp2p-safe': cardSafe,
  '/about': cardAbout,
  '/p2p-merchant-india': cardMerchant,
};

/** What the game's card shows, in its own words. */
const GAME_CARD_ALT = 'SuperCricket with Bhai: today’s balls and the Orange Cap';

/** What every page of the public site says of itself before its own words: whose site it is, and that it may be indexed. */
export async function siteMetadata(): Promise<Metadata> {
  const origin = await publicOrigin();
  return {
    metadataBase: new URL(origin),
    // No template: every page in `src/content/site.ts` writes its own complete title, so a template would
    // append the product's name to a title that already ends with it.
    title: `${SITE_NAME} — buy and sell USDT in India`,
    description: TAGLINE,
    // The public site is the only part of this build that may be indexed.
    robots: FINDABLE,
    // A page's own `openGraph` replaces this one; every page sets its own, with the share card (`pageMetadata`).
    openGraph: { siteName: SITE_NAME, type: 'website', locale: 'en_IN' },
  };
}

/**
 * One public page's metadata: its title and description, its one canonical URL, and the card a link to it shows. On a rate
 * page the title and the description name the market's rate, the same reading the page itself prints (`livePage`).
 *
 * Written once for every public page. A page's `openGraph` replaces the layout's rather than merging with it, so the
 * site name and locale are said here, beside the page's own title, or a shared link would lose them.
 *
 * The card (`_landing/og/`, drawn by `pnpm --filter @inrp2p/web og:card`) is the page's first screen reduced to a
 * picture — Bhai at his window, the page's word in lights over it, its heading and lede — so a preview never says more
 * than the page does.
 */
export async function pageMetadata(written: SitePage): Promise<Metadata> {
  const [origin, page] = await Promise.all([publicOrigin(), livePage(written)]);
  const url = `${origin}${page.path === '/' ? '' : page.path}`;
  // The card's alt text is its own words, in the order it shows them: the page's own, without today's figures.
  // A page about the game (ADR 0051) — the game's own, a match's, the Hinglish guide — shows the game's card.
  const own = CARDS[page.path] ?? (page.game ? cardGame : card);
  const { slogan, lede } = HOME_WORDS.en.hero;
  const words = page.path === '/' ? `${slogan.join(' ')} ${lede}` : `${plainTerms(written.h1)} ${plainTerms(written.lede)}`;
  const alt = page.game ? GAME_CARD_ALT : `${SITE_NAME}. ${words}`;
  const image = { url: own.src, width: own.width, height: own.height, alt };
  // A page's words may name the trader programme's terms (`{margin}`, `{fee}`); a search result shows them filled in.
  const title = plainTerms(page.title);
  const description = plainTerms(page.description);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      siteName: SITE_NAME,
      locale: 'en_IN',
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}
