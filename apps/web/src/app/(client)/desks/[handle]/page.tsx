import { notFound, redirect } from 'next/navigation';
import { clientDestinations } from '@inrp2p/portal';
import { businessNow, clientDeskState } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { deskByHandle, deskPage } from '@inrp2p/traders';
import { DESK_WORDS } from '../../../../content/window/desks.ts';
import { EXCHANGE_WORDS } from '../../../../content/window/exchange.ts';
import { FRAME_WORDS } from '../../../../content/window/frame.ts';
import { LINK_WORDS } from '../../../../content/window/links.ts';
import { currentLang } from '../../../../i18n/server.ts';
import { protectionOfRequest, workspacePage } from '../../../../server/client.ts';
import { matchOn } from '../../_play/match.ts';
import { WindowLang } from '../../../../components/window/words.tsx';
import { PageHead } from '../../_workspace/PageHead.tsx';
import { placesOf } from '../../exchange/places.ts';
import { landingOf } from '../../exchange/print.ts';
import { DeskDealScreen } from './DeskDealScreen.tsx';

export const dynamic = 'force-dynamic';

type Params = { direction?: string | string[]; fixed?: string | string[]; amount?: string | string[] };

/** What the desk's public page hands over: a direction, a fixed side and an amount — taken only when well formed. */
function startFrom(p: Params) {
  const direction = p.direction === 'SELL_USDT' || p.direction === 'BUY_USDT' ? p.direction : null;
  const fixed = p.fixed === 'QUOTE' ? ('QUOTE' as const) : ('BASE' as const);
  const amount = typeof p.amount === 'string' && /^\d{1,15}(\.\d{1,6})?$/.test(p.amount) && /[1-9]/.test(p.amount) ? p.amount : '';
  return { direction, fixed, amount } as const;
}

/**
 * A deal at a trader's own window, in the client's workspace (ADR 0020): their live prices, the amount, where the money
 * lands, then a firm price held for a minute. A person who signed in from the desk's page with no account yet opens one
 * first and comes back here. A draft desk, or no desk, is "not found".
 */
export default async function ClientDeskPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<Params> }) {
  const { handle } = await params;
  const query = await searchParams;
  const ctx = await workspacePage();
  if (ctx.access.kind !== 'MEMBER') {
    const qs = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => typeof e[1] === 'string')).toString();
    redirect(`/open-account?next=${encodeURIComponent(`/desks/${encodeURIComponent(handle)}${qs ? `?${qs}` : ''}`)}`);
  }
  const member = ctx.access.member;
  const [page, desk] = await Promise.all([deskPage(ctx.db, handle), deskByHandle(ctx.db, handle)]);
  if (!page || !desk) notFound();
  const [state, destinations, protection, now, lang] = await Promise.all([
    clientDeskState(ctx.db, member.clientId, desk.id),
    clientDestinations(ctx.db, member.clientId),
    protectionOfRequest(),
    businessNow(ctx.db),
    currentLang(),
  ]);
  const { tabs, form, quote } = EXCHANGE_WORDS[lang];
  const { how, deal } = LINK_WORDS[lang];
  const today = dayOf(now.getTime());

  return (
    <>
      <PageHead title={page.displayName} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(today) !== null}>
        <DeskDealScreen
          desk={page}
          blocked={state.relation?.status === 'BLOCKED'}
          maxDeal={state.relation?.maxDeal ?? null}
          liveQuote={state.liveQuote}
          to={state.liveQuote ? landingOf(state.liveQuote.destination, destinations) : null}
          deals={state.deals}
          places={placesOf(destinations)}
          anyWallet={destinations.wallets.length > 0}
          who={{ canAccept: member.canAcceptQuotes, isAdmin: member.role === 'CLIENT_ADMIN', protection, email: ctx.access.label, clientName: member.clientName }}
          start={startFrom(query)}
          now={now.toISOString()}
          serial={today.replaceAll('-', '').slice(2)}
          words={{ desk: DESK_WORDS[lang], slip: { tabs, form, quote }, how, about: deal.desk }}
        />
      </WindowLang>
    </>
  );
}
