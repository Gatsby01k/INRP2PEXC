import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { requireClientSession } from '@inrp2p/identity';
import { DESK_NAME_COOKIE, isDeskName } from '../../components/desk-name.ts';
import { recordTraderEntry } from '../../server/acquisition-app.ts';
import { APP_METADATA, APP_VIEWPORT } from '../../server/app-frame.ts';
import { getRuntime } from '../../server/runtime.ts';
import { publicOrigin } from '../../server/site.ts';
import { TRADERS_PATH, surfaceForHost } from '../../server/surface.ts';
import { Entrance } from '../sign-in/Entrance.tsx';
import { telegramOffer } from '../sign-in/telegram-offer.ts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Open your exchange — INRP2P Exchange', ...APP_METADATA };
export const viewport: Viewport = APP_VIEWPORT;

/**
 * "Open your exchange" — the public way in for a trader or broker: their own exchange on INRP2P, which starts as a trader
 * application (docs/TRADERS.md §3).
 *
 * It is the entrance at another window — one with nobody's name on it yet, or the one the visitor typed on the trader page
 * (ADR 0052) — with the same slip and the same two ways in, Telegram and an email code. What differs is what they open:
 * the trader application, for somebody who has no workspace yet, or Traders for one who has. Nobody is provisioned by hand
 * and nobody is allow-listed: anyone may apply, and nothing they submit is usable until the desk has verified it and
 * approved them. The Exchange stays closed to them all the while.
 */
export default async function BecomeATraderPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const rt = getRuntime();
  const h = await headers();
  if (surfaceForHost(h.get('host'), rt.hosts) !== 'CLIENT') notFound();
  // From `inrp2p.com/traders`: the visitor reached the app (migration 0053). Nothing is recorded for anyone else.
  await recordTraderEntry();
  // Someone already signed in goes straight to where their application, or their trader screen, is.
  const signedIn = await requireClientSession(rt.clientAuth, rt.appDb, h).then(
    () => true,
    () => false,
  );
  if (signedIn) redirect('/traders');
  const site = await publicOrigin();
  const name = (await cookies()).get(DESK_NAME_COOKIE)?.value;
  // The way back is the trader page the visitor came from, not the client site's home.
  return (
    <Entrance
      home={`${site}${TRADERS_PATH}`}
      mode="TRADER"
      telegram={await telegramOffer((await searchParams).error, { first: true })}
      address={name && isDeskName(name) ? { host: new URL(site).host, name } : null}
    />
  );
}
