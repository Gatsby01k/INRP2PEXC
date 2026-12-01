import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Money } from '@inrp2p/kernel';
import { clientFirstPlaces } from '@inrp2p/desk';
import { deskTraders } from '@inrp2p/traders';
import { MarkArt } from '../../../components/MarkArt.tsx';
import { can, operatorPage } from '../../../server/operator.ts';
import { usdt } from '../_desk/format.ts';
import { KpiBand, LinkTabs, Page, PageBody, PageHeader } from '../_desk/ui.tsx';
import { bookStyles as b } from '../_book/parts.tsx';
import { type FunnelGrouping, traderFunnel } from '../../../server/acquisition-funnel.ts';
import { publicOrigin } from '../../../server/site.ts';
import { Acquisition } from './Acquisition.tsx';
import { ProgramForm } from './ProgramForm.tsx';
import { TraderList } from './TraderList.tsx';
import { Icon } from '../_desk/icons.tsx';
import q from '../queue.module.css';

export const dynamic = 'force-dynamic';

/**
 * Traders, for the desk (`traders:view`). Three views: the traders — what waits for a decision first, as the page's one
 * orange moment, then every trader with what matters for routing — and the programme, the settings every approval and
 * every deal starts from, on a page of its own so the list is never under a form — and where traders come from, the trader
 * acquisition page's funnel (migration 0053). Anyone can apply through "Become a
 * trader"; nothing an applicant submits is usable until it is verified here.
 */
export default async function TradersDeskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await operatorPage();
  if (!can(ctx, 'traders:view')) notFound();
  const params = await searchParams;
  const view = params.view === 'programme' ? 'programme' : params.view === 'acquisition' ? 'acquisition' : 'traders';
  const { program, traders } = await deskTraders(ctx.db);
  // Where traders come from (migration 0053): the trader page's visitors, and how far each got.
  const days = Number(params.days);
  const by: FunnelGrouping = params.by === 'ref' || params.by === 'segment' ? params.by : 'campaign';
  const funnel = view === 'acquisition' ? await traderFunnel(ctx.db, { days: [7, 30, 90].includes(days) ? days : 30, by }) : null;
  // Where each trader first signed in from (migration 0052): for whoever may manage clients, as on a client's page.
  const places = can(ctx, 'client:manage') ? await clientFirstPlaces(ctx.db, traders.map((t) => t.clientId)) : {};
  const review = traders.filter((t) => t.status === 'UNDER_REVIEW').length;
  const changes = traders.filter((t) => t.status !== 'UNDER_REVIEW' && t.awaitingReview > 0).length;
  const approved = traders.filter((t) => t.status === 'APPROVED' || t.status === 'PAUSED');
  const online = approved.filter((t) => t.status === 'APPROVED' && t.available).length;
  const unresolved = traders.reduce((n, t) => n + t.unresolved, 0);
  const open = traders.reduce((n, t) => n + t.openOrders, 0);
  const reserve = approved.reduce((s, t) => s.add(Money.parse(t.reserveBalance, 'USDT')), Money.zero('USDT'));
  const decide = review + changes;
  const first = traders.find((t) => t.status === 'UNDER_REVIEW' || t.awaitingReview > 0);

  return (
    <Page>
      <PageHeader
        section="traders"
        meta={`${approved.length} approved · ${review} new application${review === 1 ? '' : 's'} · ${changes} settlement change${changes === 1 ? '' : 's'}`}
        tabs={
          <LinkTabs
            label="Traders views"
            items={[
              { href: '/trader-desk', label: 'Traders', count: traders.length, current: view === 'traders', ...(decide > 0 ? { tone: 'brand' as const } : {}) },
              { href: '/trader-desk?view=programme', label: 'Programme', current: view === 'programme' },
              { href: '/trader-desk?view=acquisition', label: 'Acquisition', current: view === 'acquisition' },
            ]}
          />
        }
      />
      <PageBody>
        {view === 'programme' ? (
          <ProgramForm program={program} canConfigure={can(ctx, 'traders:configure')} />
        ) : funnel ? (
          <Acquisition funnel={funnel} publicOrigin={await publicOrigin()} />
        ) : (
          <>
            <div className={b.strip} aria-label="Trader programme">
              <Link href={first ? `/trader-desk/${first.traderId}` : '/trader-desk'} className={q.focus} {...(decide === 0 ? { 'data-calm': '' } : {})}>
                <MarkArt className={q.focusArt} stages={decide === 0 ? 3 : 1} hub={false} />
                <span className={q.focusLabel}>{decide > 0 ? [review > 0 ? `${review} application${review === 1 ? '' : 's'}` : '', changes > 0 ? `${changes} settlement change${changes === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') : 'Nothing to decide'}</span>
                <span className={q.focusFigure}>
                  <span className={q.focusCount}>{decide}</span>
                  <span className={q.focusWords}>{decide === 0 ? 'every trader is decided' : decide === 1 ? 'trader waits for you' : 'traders wait for you'}</span>
                </span>
                {first ? (
                  <span className={q.focusGo}>
                    Open {first.clientName}
                    <Icon name="arrowRight" size={14} />
                  </span>
                ) : (
                  <span className={q.focusNote}>{program.autoReview ? 'Rules approve the clear ones' : 'New applications show up here'}</span>
                )}
              </Link>
              <KpiBand
                  label="Traders at work"
                  items={[
                    { key: 'o', icon: 'traders' as const, label: 'Online now', value: `${online} of ${approved.length}`, sub: 'approved traders taking work', ...(online === 0 ? { tone: 'muted' as const } : {}) },
                    { key: 'n', icon: 'deals' as const, label: 'Open orders', value: String(open), sub: 'accepted or in progress' },
                    { key: 'u', icon: 'problems' as const, label: 'Unresolved', value: String(unresolved), sub: unresolved > 0 ? 'owed and not yet settled' : 'nothing owed', ...(unresolved > 0 ? { tone: 'danger' as const } : { tone: 'muted' as const }) },
                    { key: 'r', icon: 'vault' as const, label: 'Reserves held', value: usdt(reserve.toDecimalString()), sub: program.autoAssign ? 'requests routed automatically' : 'requests assigned by hand' },
                  ]}
                />
            </div>
            <section className={`${b.sheet} ${b.bookTable}`} aria-label="Every trader">
              <TraderList traders={traders} places={places} />
            </section>
          </>
        )}
      </PageBody>
    </Page>
  );
}
