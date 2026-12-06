import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { type Challenge, batterOf, playBoard } from '@inrp2p/robot';
import { publicMarketRates } from '@inrp2p/pricing';
import { clientActorIfSignedIn } from '../../server/client.ts';
import { getRuntime } from '../../server/runtime.ts';
import { publicOrigin } from '../../server/site.ts';
import { surfaceForHost } from '../../server/surface.ts';
import type { SuperCricketPageProps } from './SuperCricketPage.tsx';

/** The game's page is the app host's: anywhere else it is not here (the public domain sends the address there first). */
export async function onAppHost(): Promise<void> {
  if (surfaceForHost((await headers()).get('host'), getRuntime().hosts) !== 'CLIENT') notFound();
}

/** Two places after the point, as the rate card and the site write a rupee rate. */
const rupees = (rate: string): string => {
  const [whole = '0', part = ''] = rate.split('.');
  return `${whole}.${(part + '00').slice(0, 2)}`;
};

/**
 * What the game's page shows (ADR 0048): today's table with the reader's own place in it, the name they bat under, the
 * market rate for the line a challenge carries, and where signing in and the mark lead. Read for every request: a table
 * changes with every innings.
 */
export async function pageProps({ challenge, back }: { readonly challenge: Challenge | null; readonly back: string }): Promise<SuperCricketPageProps> {
  const rt = getRuntime();
  const actor = await clientActorIfSignedIn();
  const [board, who, rates] = await Promise.all([
    playBoard(rt.appDb, { userId: actor?.userId ?? null, limit: 10 }),
    actor ? batterOf(rt.appDb, actor.userId) : Promise.resolve(null),
    publicMarketRates(rt.appDb).catch(() => null),
  ]);
  return {
    board,
    serverNow: Date.now(),
    signedIn: actor !== null,
    name: who?.name ?? null,
    suggestion: who?.suggestion ?? '',
    rate: rates?.SELL_USDT ? rupees(rates.SELL_USDT) : null,
    challenge,
    signIn: `/sign-in?${new URLSearchParams({ next: back }).toString()}`,
    home: actor ? '/exchange' : await publicOrigin(),
  };
}
