import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { sql } from 'kysely';
import { hitRateLimit } from '@inrp2p/commands';
import { clientDestinations } from '@inrp2p/portal';
import { clientLinkState, deskDealLinkView } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { deskPage } from '@inrp2p/traders';
import { Door, DoorLink } from '../../../components/door/Door.tsx';
import { DESK_WORDS } from '../../../content/window/desks.ts';
import { EXCHANGE_WORDS } from '../../../content/window/exchange.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { LINK_WORDS } from '../../../content/window/links.ts';
import { currentLang } from '../../../i18n/server.ts';
import { protectionOfRequest, workspacePage } from '../../../server/client.ts';
import { callerIpHash } from '../../../server/link.ts';
import { getRuntime } from '../../../server/runtime.ts';
import { appOrigin } from '../../../server/site.ts';
import { surfaceForHost } from '../../../server/surface.ts';
import { matchOn } from '../../(client)/_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { placesOf } from '../../(client)/exchange/places.ts';
import { landingOf } from '../../(client)/exchange/print.ts';
import { DealLinkScreen } from './DealLinkScreen.tsx';
import { LinkTakeScreen } from './LinkTakeScreen.tsx';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'A deal for you',
  // A deal link is one person's: never indexed, previewed or summarised by anything that follows it.
  robots: { index: false, follow: false, nocache: true },
};

/** Opens a person may make of deal links from one address in a minute: enough to read and reload, not to guess. */
const OPENS_PER_MINUTE = 30;

/**
 * A desk's deal link (ADR 0020 §2.9), as anyone holding it sees it before signing in: the desk, the deal at the desk's
 * rate, the exact amounts the client sends and receives, and until when it can be taken. Never the desk's own USDT or
 * INRP2P's fee. Opening it takes nothing: the first person to sign in and take it is the only one who ever can, in the
 * client's workspace. An unknown token is "not found", like one that never existed.
 */
export default async function DealLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rt = getRuntime();
  const surface = surfaceForHost((await headers()).get('host'), rt.hosts);
  if (!/^[0-9A-Za-z]{16,64}$/.test(token)) notFound();
  if (surface === 'CLIENT') return <ClientLinkPage token={token} />;
  if (surface !== 'PUBLIC') notFound();
  await hitRateLimit(rt.appDb, { bucket: 'desk_link_open_ip', subject: await callerIpHash(), limit: OPENS_PER_MINUTE, windowSeconds: 60 });
  const view = await deskDealLinkView(rt.appDb, token);
  if (!view) notFound();
  const [desk, now, lang] = await Promise.all([
    deskPage(rt.appDb, view.desk.handle),
    sql<{ now: Date }>`select inrp2p_now() as now`.execute(rt.appDb).then((r) => r.rows[0]!.now),
    currentLang(),
  ]);

  return (
    <Door lang={lang} home="/">
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <DealLinkScreen view={view} desk={desk} now={now.toISOString()} takeUrl={`${appOrigin()}/d/${token}`} words={LINK_WORDS[lang].deal} how={LINK_WORDS[lang].how} />
      </WindowLang>
    </Door>
  );
}

/**
 * The same link in the client's workspace host, signed in (the proxy sends a stranger to sign in and back here): the
 * person takes the deal — opening an account first if they have none — and accepts its firm price. Once it became their
 * trade, the link takes them to it.
 */
async function ClientLinkPage({ token }: { token: string }) {
  const ctx = await workspacePage();
  if (ctx.access.kind !== 'MEMBER') redirect(`/open-account?next=${encodeURIComponent(`/d/${token}`)}`);
  const member = ctx.access.member;
  const state = await clientLinkState(ctx.db, member.clientId, token);
  if (!state) notFound();
  if (state.tradeRef) redirect(`/trades/${state.tradeRef}`);
  const [desk, destinations, protection, now, lang] = await Promise.all([
    deskPage(ctx.db, state.link.desk.handle),
    clientDestinations(ctx.db, member.clientId),
    protectionOfRequest(),
    sql<{ now: Date }>`select inrp2p_now() as now`.execute(ctx.db).then((r) => r.rows[0]!.now),
    currentLang(),
  ]);
  const words = LINK_WORDS[lang];
  const { form, quote } = EXCHANGE_WORDS[lang];
  return (
    <Door lang={lang} home="/exchange" side={<DoorLink href="/desks">{words.deal.mine}</DoorLink>}>
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <LinkTakeScreen
          token={token}
          state={state}
          desk={desk}
          to={state.liveQuote ? landingOf(state.liveQuote.destination, destinations) : null}
          places={placesOf(destinations)}
          anyWallet={destinations.wallets.length > 0}
          who={{ canAccept: member.canAcceptQuotes, isAdmin: member.role === 'CLIENT_ADMIN', protection, email: ctx.access.label, clientName: member.clientName }}
          now={now.toISOString()}
          words={words.deal}
          how={words.how}
          held={DESK_WORDS[lang].held}
          slip={{ form, quote }}
        />
      </WindowLang>
    </Door>
  );
}
