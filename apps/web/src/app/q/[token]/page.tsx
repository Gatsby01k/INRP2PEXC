import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isDomainError } from '@inrp2p/kernel';
import { type QuoteLinkView, viewQuoteLink } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { Door } from '../../../components/door/Door.tsx';
import { EXCHANGE_WORDS } from '../../../content/window/exchange.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { LINK_WORDS } from '../../../content/window/links.ts';
import { currentLang } from '../../../i18n/server.ts';
import { appDatabase } from '../../../server/database.ts';
import { quoteDepsForWeb } from '../../../server/quotes.ts';
import { callerIpHash } from '../../../server/link.ts';
import { appOrigin } from '../../../server/site.ts';
import { matchOn } from '../../(client)/_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { QuoteLinkScreen } from './QuoteLinkScreen.tsx';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your price',
  // A private price must never be indexed, previewed or summarised by anything that follows the link.
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The shareable quote link (D-01, W3b), at Bhai's window.
 *
 * This page is public because it has to be: the person holding the link may have no account at all. So it is
 * built on the premise that opening it authorizes nothing. It reads the quote through the client projection,
 * which cannot carry a route, a margin or a provider, and the only thing it writes is that the link was opened.
 *
 * Accepting is a separate act that needs a code sent to a verified address of someone the client already
 * authorized to decide. Holding the link is not authority, and this page never treats it as such.
 */
export default async function QuoteLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let view: QuoteLinkView;
  try {
    view = await viewQuoteLink(appDatabase(), quoteDepsForWeb(), { token, ipHash: await callerIpHash() });
  } catch (e) {
    // An unknown, revoked or malformed token is indistinguishable from one that never existed, so a link cannot
    // be used to find out which quotes are live.
    if (isDomainError(e) && (e.code === 'LINK_NOT_FOUND' || e.code === 'INVALID_ARGUMENT')) notFound();
    throw e;
  }
  const lang = await currentLang();
  const words = LINK_WORDS[lang];

  return (
    <Door lang={lang} home="/">
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(Date.parse(view.serverTime))) !== null}>
        <QuoteLinkScreen view={view} token={token} app={appOrigin()} words={words.quote} price={EXCHANGE_WORDS[lang].quote} how={words.how} />
      </WindowLang>
    </Door>
  );
}
