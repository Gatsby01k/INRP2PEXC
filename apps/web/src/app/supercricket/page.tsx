import type { Metadata } from 'next';
import { publicOrigin } from '../../server/site.ts';
import card from './og/card.jpg';
import { onAppHost, pageProps } from './load.ts';
import { SuperCricketPage } from './SuperCricketPage.tsx';

export const dynamic = 'force-dynamic';

const title = 'SuperCricket with Bhai · INRP2P';
const description = 'Everybody bats the same balls today. The top score wears the Orange Cap. Free to play.';
const image = { url: card.src, width: card.width, height: card.height, alt: 'SuperCricket with Bhai: today’s balls and the Orange Cap' };

export async function generateMetadata(): Promise<Metadata> {
  return {
    // The card is fetched from the public domain, whose robots.txt lets a messenger's fetcher have it; the app's host
    // asks every crawler to stay out of all but the game's own pages.
    metadataBase: new URL(await publicOrigin()),
    title,
    description,
    // A game on the app's host, sent around by link: never indexed.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: 'INRP2P Exchange', locale: 'en_IN', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/** SuperCricket (ADR 0048): the day's balls, the Orange Cap and today's table, for anybody. */
export default async function SuperCricketRoute() {
  await onAppHost();
  return <SuperCricketPage {...await pageProps({ challenge: null, back: '/supercricket' })} />;
}
