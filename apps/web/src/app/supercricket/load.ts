import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { type Challenge, batterOf, playBoard, prizeResults, prizesOf } from '@inrp2p/robot';
import { prizeOn, prizesSince } from '@inrp2p/robot/prize';
import { dayOf } from '@inrp2p/robot/super-over';
import { publicMarketRates } from '@inrp2p/pricing';
import { clientActorIfSignedIn } from '../../server/client.ts';
import { getRuntime } from '../../server/runtime.ts';
import { publicOrigin } from '../../server/site.ts';
import { surfaceForHost } from '../../server/surface.ts';
import { matchOn } from '../(client)/_play/match.ts';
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
 * market rate for the line a challenge carries, and where signing in and the mark lead. On a prize day (ADR 0050) the table
 * shows every paid place; on a match day the sides' runs; for a signed-in winner, their prizes; and for a fortnight after
 * a prize day, who won it and what was sent. Read for every request: a table changes with every innings.
 */
export async function pageProps({ challenge, back }: { readonly challenge: Challenge | null; readonly back: string }): Promise<SuperCricketPageProps> {
  const rt = getRuntime();
  const actor = await clientActorIfSignedIn();
  const today = dayOf(Date.now());
  const prize = prizeOn(today);
  const [board, who, rates, mine, results] = await Promise.all([
    playBoard(rt.appDb, { userId: actor?.userId ?? null, limit: prize ? prize.places : 10, sides: matchOn(today) !== null }),
    actor ? batterOf(rt.appDb, actor.userId) : Promise.resolve(null),
    publicMarketRates(rt.appDb).catch(() => null),
    actor ? prizesOf(rt.appDb, actor.userId) : Promise.resolve(null),
    Promise.all(prizesSince(today, 14).filter((p) => p.day < today).map((p) => prizeResults(rt.appDb, p.day))),
  ]);
  return {
    board,
    serverNow: Date.now(),
    signedIn: actor !== null,
    name: who?.name ?? null,
    suggestion: who?.suggestion ?? '',
    rate: rates?.SELL_USDT ? rupees(rates.SELL_USDT) : null,
    challenge,
    prizes: mine,
    results: results.filter((r) => r.closed && r.rows.length > 0),
    signIn: `/sign-in?${new URLSearchParams({ next: back }).toString()}`,
    home: actor ? '/exchange' : await publicOrigin(),
  };
}
