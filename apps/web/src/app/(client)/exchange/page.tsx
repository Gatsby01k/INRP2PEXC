import { cookies } from 'next/headers';
import { telegramFromEnv, webPushPublicKey } from '@inrp2p/adapters';
import { telegramLinkOf } from '@inrp2p/clients';
import { Money, Rate, bazaarFor, bazaarOpenAt } from '@inrp2p/kernel';
import { clientHistory, exchangeView } from '@inrp2p/portal';
import { businessNow, currentPeerPolicy } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { EXCHANGE_WORDS } from '../../../content/window/exchange.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { currentLang } from '../../../i18n/server.ts';
import { clientPage, protectionOfRequest, workspaceContext } from '../../../server/client.ts';
import { recentDeals } from '../../../server/live-deal.ts';
import { marketReading } from '../../../server/market.ts';
import { matchOn } from '../_play/match.ts';
import { GREETED_COOKIE } from '../_robot/greeted.ts';
import { type AskedDeal, type PageParams, askedAgain, askedDeal } from '../../../components/asked-deal.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { ExchangeScreen, type RequestDraft } from './ExchangeScreen.tsx';
import { paise } from './print.ts';

export const dynamic = 'force-dynamic';
/** The rate is worth a moment of the page's time and no more: past it, the page goes out and the browser reads it. */
const RATE_WAIT_MS = 250;

/** The deal the person came with, written on the slip as they said it. Sending it is still theirs to do. */
function draftFrom(deal: AskedDeal | null): RequestDraft | undefined {
  if (!deal) return undefined;
  return { direction: deal.direction, ...(deal.amount ? { amount: deal.amount, ...(deal.inr ? { fixedSide: 'QUOTE' as const } : {}) } : {}), ...(deal.rate ? { targetRate: deal.rate } : {}) };
}

/**
 * ADR 0033 "Keep looking": a wait that ended offers the same terms again in one tap — the request it names, the client's
 * own, read back into the form (direction, amount, which side was fixed, its price). Anything else is ignored.
 */
async function againDraft(db: Parameters<typeof exchangeView>[0], clientId: string, ref: string | null): Promise<RequestDraft | undefined> {
  if (ref === null) return undefined;
  const r = await db.selectFrom('trade_request').select(['direction', 'fixed_side', 'requested_base_minor', 'requested_quote_minor', 'target_rate_micro'])
    .where('ref', '=', ref).where('client_id', '=', clientId).where('desk_id', 'is', null).executeTakeFirst();
  if (!r) return undefined;
  const amount = r.fixed_side === 'BASE' ? Money.ofMinor(r.requested_base_minor!, 'USDT').toDecimalString() : Money.ofMinor(r.requested_quote_minor!, 'INR').toDecimalString();
  const trim = (d: string) => (d.includes('.') ? d.replace(/0+$/, '').replace(/\.$/, '') : d);
  return {
    direction: r.direction, fixedSide: r.fixed_side, amount: trim(amount),
    ...(r.target_rate_micro !== null ? { targetRate: trim(Rate.ofMicro(r.target_rate_micro, 'CLIENT').toDecimalString()) } : {}),
  };
}

/**
 * Sell and buy (UX_FLOWS F1, F3): the one screen a client spends time on, drawn as Bhai's window (DECISIONS D-47).
 *
 * A client has at most one live conversation: a slip being priced, or a price counting down. The server decides which of
 * those it is; the screen only draws it. Everything shown comes from the domain's own client projections, so there is no
 * figure here nobody committed to — and the clock the countdown runs on is the database's, the one acceptance is judged
 * by. The market's rate is the one figure from outside, and the page always calls it about.
 */
export default async function ExchangePage({ searchParams }: { searchParams: Promise<PageParams> }) {
  const ctx = await clientPage();
  const [view, now, params, recent, protection, who, jar, lang, reading, policy] = await Promise.all([
    exchangeView(ctx.db, ctx.access.clientId),
    businessNow(ctx.db),
    searchParams,
    recentDeals(ctx.db, ctx.access.clientId),
    protectionOfRequest(),
    workspaceContext().then((w) => w.access),
    cookies(),
    currentLang(),
    Promise.race([marketReading(), new Promise<null>((r) => setTimeout(r, RATE_WAIT_MS, null))]),
    currentPeerPolicy(ctx.db),
  ]);
  const words = EXCHANGE_WORDS[lang];
  const given = (await againDraft(ctx.db, ctx.access.clientId, askedAgain(params))) ?? draftFrom(askedDeal(params));
  const draft = given && params.own === '1' ? { ...given, own: true } : given;
  // Bhai remembers the client's last completed deal before a new one (ADR 0034 addendum): from the recent deals when it is
  // among them, else read once — only then, and only for a client that has traded at all.
  const idle = !(view.request && (view.request.status === 'OPEN' || view.request.status === 'QUOTED'));
  const remembered = recent.rows.find((r) => r.status === 'COMPLETED' && !r.peerDeal)
    ?? (idle && recent.rows.length > 0 ? (await clientHistory(ctx.db, ctx.access.clientId, { limit: 1, filter: 'completed' }))[0] : undefined)
    ?? null;
  // ADR 0032: a waiting client is told where it will hear of its price — its Telegram, and its email when it has a real one.
  const waiting = view.request?.status === 'OPEN' && view.request.waitingUntil !== null;
  const telegram = waiting ? await telegramLinkOf(ctx.db, ctx.actor.userId) : null;
  const alerts = waiting
    ? { telegram: { on: telegram?.status === 'ACTIVE', username: telegram?.username ?? null, bot: telegramFromEnv() !== null }, email: who.email, pushKey: webPushPublicKey(process.env) }
    : { telegram: { on: false, username: null }, email: null };

  return (
    <>
      <PageHead title={words.page} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <ExchangeScreen
          view={view}
          words={words}
          canAccept={ctx.access.canAcceptQuotes}
          serverTime={now.toISOString()}
          recent={recent}
          remembered={remembered}
          greeted={jar.get(GREETED_COOKIE)?.value === '1'}
          who={{ isAdmin: ctx.access.role === 'CLIENT_ADMIN', protection, email: who.label, clientName: ctx.access.clientName }}
          alerts={alerts}
          rates={reading && { SELL_USDT: paise(reading.SELL_USDT), BUY_USDT: paise(reading.BUY_USDT), at: reading.at.toISOString() }}
          // ADR 0054: the evening hour is offered on the slip only while Bazaar is on.
          meeting={policy.bazaar ? { at: bazaarFor(now).toISOString(), openNow: bazaarOpenAt(now) !== null } : null}
          serial={dayOf(now.getTime()).replaceAll('-', '').slice(2)}
          draft={draft}
        />
      </WindowLang>
    </>
  );
}
