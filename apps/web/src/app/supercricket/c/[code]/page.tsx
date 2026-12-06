import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { challengeOf } from '@inrp2p/robot';
import { getRuntime } from '../../../../server/runtime.ts';
import { publicOrigin } from '../../../../server/site.ts';
import card from '../../og/card.jpg';
import { onAppHost, pageProps } from '../../load.ts';
import { SuperCricketPage } from '../../SuperCricketPage.tsx';

export const dynamic = 'force-dynamic';

const description = 'The same balls, one tap a ball. Bat them free with Bhai. The top score of the day wears the Orange Cap.';
const image = { url: card.src, width: card.width, height: card.height, alt: 'SuperCricket with Bhai: beat this innings' };

/** The card a friend's link shows in WhatsApp or Telegram: whose runs, and to beat them. */
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const challenge = await challengeOf(getRuntime().appDb, (await params).code).catch(() => null);
  const title = challenge ? `${challenge.name ?? 'A friend'} made ${challenge.runs} in SuperCricket. Beat it.` : 'SuperCricket with Bhai';
  return {
    // The card from the public domain, as on the game's page.
    metadataBase: new URL(await publicOrigin()),
    title,
    description,
    // Somebody's own innings, sent on purpose: never indexed.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: 'INRP2P Exchange', locale: 'en_IN', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/**
 * A link to beat an innings (ADR 0048): `/supercricket/c/<code>` opens the game on the balls that innings was bowled,
 * with its target on the scoreboard. An innings that is not there — or one the desk took off the tables — opens today's
 * game instead.
 */
export default async function ChallengeRoute({ params }: { params: Promise<{ code: string }> }) {
  await onAppHost();
  const code = (await params).code;
  const challenge = await challengeOf(getRuntime().appDb, code);
  if (!challenge) redirect('/supercricket');
  return <SuperCricketPage {...await pageProps({ challenge, back: `/supercricket/c/${challenge.code}` })} />;
}
