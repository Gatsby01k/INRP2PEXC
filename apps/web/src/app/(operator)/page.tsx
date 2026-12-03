import { isDomainError } from '@inrp2p/kernel';
import { type QueueGroupKey, deskQuote, deskRequest, deskStrip, deskSwitchboard, deskTrade, githubPulse, lampsOf, pultFacts, systemHealth, waitingFor } from '@inrp2p/desk';
import { optionalEnv } from '../../server/env.ts';
import { can, operatorPage } from '../../server/operator.ts';
import { ContextPanel } from './_desk/ContextPanel.tsx';
import { badgesOf, holdOf, nowOf, peerBookOf, queueOf } from './_desk/reads.ts';
import { LiveRefresh } from './_desk/Keyboard.tsx';
import { dateTime, money, pair, side, usdtFigure } from './_desk/format.ts';
import { githubWaiting, lampViews, pullViews, pulseStale, releaseView } from './_desk/pult.ts';
import { Chip, LifecycleChip, Page, PageHeader, Side } from './_desk/ui.tsx';
import { QuoteBuilder } from './_quote/QuoteBuilder.tsx';
import { SentQuote } from './_quote/SentQuote.tsx';
import { tradePerms } from './_trade/perms.ts';
import { TradeWorkspace } from './_trade/TradeWorkspace.tsx';
import { DeskQueue } from './DeskQueue.tsx';
import { Build, Business, Health, PultCards } from './Pult.tsx';
import { Switchboard, Today } from './Today.tsx';
import q from './queue.module.css';

export const dynamic = 'force-dynamic';

const VIEWS: readonly (QueueGroupKey | 'all')[] = ['all', 'needs_action', 'exception', 'settlement', 'waiting_client', 'processing'];

/** `row` is `trade:<id>` / `request:<id>` / `quote:<id>`; `do` names the panel section a hotkey asked for. */
function parseRow(value: string | undefined): { kind: 'trade' | 'request' | 'quote'; id: string } | null {
  if (!value) return null;
  const [kind, id] = value.split(':');
  return (kind === 'trade' || kind === 'request' || kind === 'quote') && id ? { kind, id } : null;
}

/** A row that no longer resolves (a stale link, a mistyped id) closes the panel rather than failing the desk. */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (isDomainError(e) && (e.code === 'NOT_FOUND' || e.code === 'INVALID_ARGUMENT')) return null;
    throw e;
  }
}

/** The lane-less actions a row can ask for, as the panel section each opens on. */
const SECTION_OF: Record<string, string> = { QUOTE: 'quote', RESOLVE_EXCEPTION: 'exception' };

/**
 * Today (UX_FLOWS W5): what needs the operator right now and how the exchange is doing. The focus and the vitals, the
 * queue's lanes, then the live queue in priority order with the context panel for the selected row beside it — the
 * quote builder for a request, the sent quote while the client decides, the trade workspace for a trade — so the queue
 * stays in view while the work is done.
 */
export default async function DeskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await operatorPage();
  const params = await searchParams;
  const rowParam = typeof params.row === 'string' ? params.row : undefined;
  const selected = parseRow(rowParam);
  const section = typeof params.do === 'string' ? params.do : undefined;
  const view = (typeof params.view === 'string' && (VIEWS as readonly string[]).includes(params.view) ? params.view : 'all') as QueueGroupKey | 'all';

  // The panel is server-rendered in the same request as the queue, so it can never show a different trade. Its read
  // starts with the queue's rather than after it: a selected row costs one round trip more, not one more page load.
  const economics = can(ctx, 'economics:view');
  // ADR 0045: the Pult's cards and GitHub's half of what waits are the owner's — merging and the release's Approve are.
  const owner = ctx.actor.roles.includes('OWNER');
  const [strip, groups, peers, health, board, hold, badges, facts, pulse, now, trade, request, quote] = await Promise.all([
    deskStrip(ctx.db, ctx.access),
    queueOf(ctx),
    peerBookOf(ctx),
    // Alarm and capacity counts are economics, as on System health: without it the vitals simply do not show them.
    economics ? systemHealth(ctx.db) : null,
    // How the exchange is set is economics too: whether clients are priced at all is a figure of the desk's own.
    economics ? deskSwitchboard(ctx.db) : null,
    holdOf(ctx),
    badgesOf(ctx),
    // Who waits (Bhai's questions, trader applications) and the real business: economics, as the health beside them.
    economics ? pultFacts(ctx.db) : null,
    owner ? githubPulse(ctx.db) : null,
    // The business clock, as the layout gives the page's ages: GitHub's word is old by it, not by this server's clock.
    nowOf(ctx),
    selected?.kind === 'trade' ? orNull(deskTrade(ctx.db, selected.id, ctx.access)) : null,
    selected?.kind === 'request' ? orNull(deskRequest(ctx.db, selected.id, ctx.access)) : null,
    selected?.kind === 'quote' ? orNull(deskQuote(ctx.db, selected.id, ctx.access)) : null,
  ]);
  const hasPanel = Boolean(trade || request || quote);

  const keep = (next: Record<string, string | null>) => {
    const p = new URLSearchParams();
    if (view !== 'all') p.set('view', view);
    for (const [k, v] of Object.entries(next)) if (v !== null) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };
  const closeHref = keep({});
  const count = (key: QueueGroupKey) => groups.find((g) => g.key === key)?.rows.length ?? 0;

  const hrefOf = (v: QueueGroupKey | 'all') => {
    const p = new URLSearchParams();
    if (v !== 'all') p.set('view', v);
    if (rowParam) p.set('row', rowParam);
    return p.toString() ? `/?${p.toString()}` : '/';
  };
  // The oldest request to price: the one tap the list of what waits offers for it.
  const mine = groups.find((g) => g.key === 'needs_action')?.rows[0];
  const first = mine ? { href: `/?row=${encodeURIComponent(mine.id)}${SECTION_OF[mine.action] ? `&do=${SECTION_OF[mine.action]}` : ''}`, who: mine.clientName } : null;
  const lamps = health ? lampsOf(health) : null;
  const waiting = waitingFor({
    lamps,
    queue: { price: count('needs_action'), stuck: count('exception'), first },
    badges: {
      approvals: can(ctx, 'adjustment:approve') || can(ctx, 'refund:approve') ? badges.approvals : 0,
      sendsWaiting: can(ctx, 'network:view') ? badges.sendsWaiting : 0,
      sendsBlocked: can(ctx, 'network:view') ? badges.sendsBlocked : 0,
      desksToReview: can(ctx, 'desks:view') ? badges.desksToReview : 0,
    },
    facts: facts
      ? {
          bhai: can(ctx, 'robot:view') ? facts.bhai : { open: 0, oldest: null },
          applications: can(ctx, 'traders:view') ? facts.applications : { open: 0, oldest: null },
          traderChanges: can(ctx, 'traders:view') ? facts.traderChanges : 0,
        }
      : null,
    github: owner ? githubWaiting(pulse) : null,
  });
  // The site's own commit, as Vercel names the deployment serving this request (unset outside Vercel).
  const liveSha = process.env.VERCEL_GIT_COMMIT_SHA || null;
  const cards =
    owner && health && lamps && facts ? (
      <PultCards
        health={<Health lamps={lampViews(lamps, health, { liveSha, pulse, worker: facts.worker })} />}
        business={
          <Business
            view={{
              ...facts.real,
              earnedToday: strip.realizedMarginTodayUsdt === undefined ? null : usdtFigure(strip.realizedMarginTodayUsdt),
              test: facts.test,
            }}
          />
        }
        build={
          <Build
            view={{
              heardAt: pulse?.snapshot.generatedAt ?? null,
              stale: pulseStale(pulse, Date.parse(now)),
              release: releaseView(pulse),
              mainRed: pulse?.snapshot.main?.ci === 'red' ? { failed: pulse.snapshot.main.failed, url: pulse.snapshot.main.ciUrl } : null,
              pulls: pullViews(pulse),
              repoUrl: `https://github.com/${pulse?.snapshot.repo ?? 'Gatsby01k/INRP2PEXC'}`,
            }}
          />
        }
      />
    ) : null;

  return (
    <Page fixed={hasPanel}>
      <PageHeader
        section="today"
        lede={null}
        meta={
          <span className={q.live}>
            <span className={q.liveDot} aria-hidden="true" />
            Live · {strip.istDay} IST · refreshes itself
          </span>
        }
      />
      <LiveRefresh seconds={20} />
      <div className={q.strip}>
        <Today
          strip={strip}
          counts={{ needs_action: count('needs_action'), exception: count('exception'), settlement: count('settlement'), waiting_client: count('waiting_client'), processing: count('processing') }}
          view={view}
          hrefOf={hrefOf}
          waiting={waiting}
          cards={cards}
          health={health}
          compact={hasPanel}
        />
        {board && !hasPanel ? (
          <Switchboard board={board} held={hold.held} may={{ robot: can(ctx, 'robot:view'), network: can(ctx, 'network:view'), traders: can(ctx, 'traders:view'), system: economics }} />
        ) : null}
      </div>
      <div className={q.split} {...(hasPanel ? { 'data-panel': '' } : {})}>
        <div className={q.list}>
          <DeskQueue groups={groups} peers={peers.byRequest} economics={ctx.access.economics} selected={rowParam ?? null} view={view} compact={hasPanel} />
        </div>
        {hasPanel ? (
          <div className={q.panelCol}>
            {request ? (
              <ContextPanel
                refLabel={request.ref}
                title={request.clientName}
                subtitle={`${side(request.direction)} ${money(request.amount, request.amountCurrency)} · ${pair(request.direction)}`}
                badges={
                  <>
                    <Side direction={request.direction} />
                    <Chip tone={request.status === 'OPEN' ? 'brand' : 'neutral'}>{request.status === 'OPEN' ? 'New request' : request.status.toLowerCase()}</Chip>
                  </>
                }
                closeHref={closeHref}
                testId="request-panel"
                label={`Quote ${request.ref}`}
              >
                <QuoteBuilder
                  request={request}
                  perms={{ quote: can(ctx, 'quote:create') && can(ctx, 'quote:send'), decline: can(ctx, 'request:decline'), withdraw: can(ctx, 'request:withdraw'), assign: can(ctx, 'traders:assign') }}
                  linkBase={optionalEnv('CLIENT_LINK_BASE') ?? ''}
                  autoFocus={section === 'quote'}
                />
              </ContextPanel>
            ) : null}
            {quote ? (
              <ContextPanel
                refLabel={quote.ref}
                title={quote.clientName}
                subtitle={`Quote sent${quote.sentAt ? ` ${dateTime(quote.sentAt)}` : ''}`}
                badges={<Side direction={quote.direction} />}
                closeHref={closeHref}
                {...(quote.tradeRef ? { recordHref: `/orders/${encodeURIComponent(quote.tradeRef)}` } : {})}
                testId="quote-context"
                label={`Quote ${quote.ref}`}
              >
                <SentQuote quote={quote} canCancel={can(ctx, 'quote:cancel')} canLink={can(ctx, 'quote_link:create')} linkBase={optionalEnv('CLIENT_LINK_BASE') ?? ''} />
              </ContextPanel>
            ) : null}
            {trade ? (
              <ContextPanel
                refLabel={trade.ref}
                title={trade.clientName}
                subtitle={`Opened ${dateTime(trade.openedAt)}`}
                badges={
                  <>
                    <Side direction={trade.direction} />
                    <LifecycleChip state={trade.lifecycle} hold={trade.hold} />
                  </>
                }
                closeHref={closeHref}
                recordHref={`/orders/${encodeURIComponent(trade.ref)}`}
                testId="trade-panel"
                label={`Trade ${trade.ref}`}
              >
                <TradeWorkspace trade={trade} perms={tradePerms(ctx)} {...(section ? { focus: section } : {})} />
              </ContextPanel>
            ) : null}
          </div>
        ) : null}
      </div>
    </Page>
  );
}
