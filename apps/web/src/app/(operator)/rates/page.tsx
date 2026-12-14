import { type AutoPricingView, autoPricingView } from '@inrp2p/desk';
import { Money } from '@inrp2p/kernel';
import { bazaarSummary, peerBookSummary } from '@inrp2p/quotes';
import { MarkArt } from '../../../components/MarkArt.tsx';
import { can, operatorPage } from '../../../server/operator.ts';
import { rate } from '../_desk/format.ts';
import { Notice, Page, PageBody, PageHeader } from '../_desk/ui.tsx';
import { AutoPricing } from './AutoPricing.tsx';
import { BazaarSwitch } from './BazaarSwitch.tsx';
import { PeerMatching } from './PeerMatching.tsx';
import r from './rates.module.css';

export const dynamic = 'force-dynamic';

const ago = (s: number | null) => (s === null ? 'never read' : s < 120 ? `${s} s ago` : s < 7200 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`);

/**
 * The market as the exchange reads it: the two prices every automatic price is held to. The page's one orange field —
 * a reading that is missing or stale says so here first, because nothing below it works without one.
 */
function MarketStage({ references }: { references: AutoPricingView['references'] }) {
  const stale = references.some((x) => !x.fresh);
  return (
    <section className={r.market} aria-label="The market right now" {...(stale ? { 'data-stale': '' } : {})}>
      <MarkArt className={r.marketArt} stages={stale ? 1 : 3} hub={false} />
      <div className={r.marketHead}>
        <span className={r.marketEyebrow}>The market right now</span>
        <span className={r.marketNote}>{stale ? 'No fresh reading — nothing is priced automatically' : 'Every automatic price is held to these two'}</span>
      </div>
      <div className={r.marketSides}>
        {references.map((x) => (
          <div key={x.direction} className={r.marketSide}>
            <span className={r.marketWho}>{x.direction === 'SELL_USDT' ? 'A client selling USDT gets' : 'A client buying USDT pays'}</span>
            <span className={r.marketRate} {...(x.rate ? {} : { 'data-none': '' })}>
              {x.rate ? rate(x.rate) : 'No reading'}
            </span>
            <span className={r.marketMeta} {...(x.fresh ? {} : { 'data-stale': '' })}>
              <i aria-hidden="true" />
              {x.direction === 'SELL_USDT' ? 'market bid' : 'market ask'} · {ago(x.ageSeconds)}
              {x.source ? ` · ${x.source}` : ''}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Prices (ADR 0025): every P2P deal is priced from its trader's own rate (ADR 0019), so what is set here is how a
 * client comes by a price — automatically, by asking traders, or from another client (ADR 0033) — and the market
 * readings and limits all of it is held to.
 */
export default async function RatesPage() {
  const ctx = await operatorPage();
  const economics = ctx.access.economics;
  const [auto, peer, bazaar] = economics ? await Promise.all([autoPricingView(ctx.db), peerBookSummary(ctx.db), bazaarSummary(ctx.db)]) : [null, null, null];

  return (
    <Page>
      <PageHeader section="rates" {...(economics ? {} : { meta: 'Hidden for your role' })} />
      <PageBody>
        {!economics || !auto ? (
          <Notice icon="lock">Prices are economics. Your role does not include economics:view.</Notice>
        ) : (
          <>
            <MarketStage references={auto.references} />
            <AutoPricing view={auto} canSet={can(ctx, 'pricing:configure')} />
            {peer ? (
              <PeerMatching
                view={{
                  enabled: peer.policy.enabled, feeBps: peer.policy.feeBps, minDealUsdt: Money.ofMinor(peer.policy.minDealUsdtMinor, 'USDT').toDecimalString().replace(/\.?0+$/, ''),
                  live: peer.live, started7d: peer.started7d, ended7d: peer.ended7d,
                }}
                canSet={can(ctx, 'pricing:configure')}
              />
            ) : null}
            {peer && bazaar ? (
              <BazaarSwitch
                view={{ meetings: peer.policy.enabled, on: bazaar.on, next: bazaar.next, buyers: bazaar.seats.buyers, sellers: bazaar.seats.sellers, recent: bazaar.recent }}
                canSet={can(ctx, 'pricing:configure')}
              />
            ) : null}
          </>
        )}
      </PageBody>
    </Page>
  );
}
