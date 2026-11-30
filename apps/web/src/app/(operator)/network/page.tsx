import { allows, networkView } from '@inrp2p/desk';
import { notFound } from 'next/navigation';
import { operatorPage } from '../../../server/operator.ts';
import { nowOf } from '../_desk/reads.ts';
import { age, dateTime, plainDecimal, usdt } from '../_desk/format.ts';
import { Chip, KpiBand, Notice, Page, PageBody, PageHeader, Section } from '../_desk/ui.tsx';
import { optionalEnv } from '../../../server/env.ts';
import { trx } from '../_desk/network.ts';
import { DepositForm, FundersTable, RegisterHdWallet, ResourceModeSwitch, SendsTable, SignerSwitch, TradesNetworkTable, TrxPriceForm, UsdtPathSwitch, WithdrawalsTable } from './NetworkPanels.tsx';
import d from '../_desk/desk.module.css';

/** A TRX price keeps every digit it was published with, without the padding zeros: "0.329785", "0.30". */
const plainPrice = (value: string): string => {
  const v = plainDecimal(value);
  return /\.\d$/.test(v) ? `${v}0` : v.includes('.') ? v : `${v}.00`;
};

export const dynamic = 'force-dynamic';

/**
 * Network budget (ADR 0017): the TRX the exchange's own signer burns, who prefunded it and what of it is free; what the
 * chain charges and what a TRX is worth now; every USDT and TRX send with its transactions and the actions a person
 * may take on it; and what each trade's transfers really cost against the fee its price carried.
 */
export default async function NetworkPage() {
  const ctx = await operatorPage();
  if (!allows(ctx.actor, 'network:view')) notFound();
  const [view, now] = await Promise.all([networkView(ctx.db), nowOf(ctx)]);
  const nowMs = new Date(now).getTime();
  const platform = view.funders.find((f) => f.funder === 'PLATFORM')!;
  const traders = view.funders.filter((f) => f.funder !== 'PLATFORM');
  const sum = (key: 'available' | 'held') => traders.reduce((s, f) => s + BigInt(f[key].replace('.', '').replace('-', '')) * (f[key].startsWith('-') ? -1n : 1n), 0n);
  const fmt = (sun: bigint) => `${sun < 0n ? '-' : ''}${(sun < 0n ? -sun : sun) / 1_000_000n}.${((sun < 0n ? -sun : sun) % 1_000_000n).toString().padStart(6, '0')}`;
  const live = view.sends.filter((s) => !['CONFIRMED', 'CANCELLED'].includes(s.status));
  const waiting = live.filter((s) => s.status === 'AWAITING_APPROVAL').length;
  const blocked = live.filter((s) => s.status === 'BLOCKED').length;
  const feesStale = !view.fees || view.fees.ageSeconds > 3600;
  const priceStale = !view.trxRate || view.trxRate.ageSeconds > 86_400;
  const mismatch = view.budgetWallet?.difference && view.budgetWallet.difference.startsWith('-') && view.budgetWallet.difference !== '-0.000000';
  // ADR 0022: on GasFree every deal pays its network in USDT out of its own escrow. What only the TRX mode needs — TRX
  // deposits and their funders, the TRX price, top-ups, what each trade burned — is not shown; switching back
  // to TRX brings it back.
  const trxMode = view.gasFree.mode !== 'GASFREE';

  return (
    <Page>
      <PageHeader
        title="Network budget"
        meta={view.hdAccount ? <>Deal addresses from {view.hdAccount.provider} · budget wallet <span className={d.mono}>{view.hdAccount.feeWallet}</span></> : 'No HD account recorded: deposit addresses are not issued by the exchange’s own wallet yet.'}
        badge={
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            <ResourceModeSwitch mode={view.gasFree.mode} canSet={allows(ctx.actor, 'settings:network_fees')} />
            {view.gasFree.mode === 'GASFREE' ? <UsdtPathSwitch path={view.gasFree.path} canSet={allows(ctx.actor, 'settings:network_fees')} /> : null}
            <SignerSwitch on={view.policy.autoSend} canSet={allows(ctx.actor, 'settings:network_fees')} />
          </span>
        }
      />
      <PageBody>
        {view.gasFree.mode === 'GASFREE' || view.gasFree.fees ? (
          <KpiBand
            label="GasFree"
            items={[
              {
                key: 'd', label: 'A deal carries', value: view.gasFree.fees ? usdt(view.gasFree.fees.perDeal) : '—', size: 'lg',
                sub: !view.gasFree.fees
                  ? 'its fees were never read'
                  : view.gasFree.path === 'POOLED'
                    ? `${usdt(view.gasFree.fees.perDealWarm)} on an account used before · ${usdt(view.gasFree.fees.perDealFresh)} on a new one`
                    : `${usdt(view.gasFree.fees.transfer)} a transfer · ${usdt(view.gasFree.fees.activation)} activation`,
                ...(view.gasFree.mode === 'GASFREE' && (!view.gasFree.fees || view.gasFree.fees.stale) ? { tone: 'danger' as const } : {}),
              },
              { key: 'r', label: 'Read from the controller', value: view.gasFree.fees ? `${age(view.gasFree.fees.observedAt, nowMs)} ago` : '—', sub: 'on chain, every ten minutes' },
              { key: 'c', label: 'Charged to deals', value: usdt(view.gasFree.charged.deals), sub: `${view.gasFree.charged.transfers} transfers · refunds ${usdt(view.gasFree.charged.clients)} · returns ${usdt(view.gasFree.charged.traders)}` },
              { key: 'p', label: 'Permits in flight', value: String(view.gasFree.livePermits), sub: 'signed, waiting for the chain' },
              ...(view.gasFree.path === 'POOLED'
                ? [{ key: 'w', label: 'Accounts waiting', value: String(view.gasFree.pool.warm), sub: `${view.gasFree.pool.resting} resting · ${view.gasFree.pool.cooldownHours} h after a deal` }]
                : []),
            ]}
          />
        ) : null}
        {view.gasFree.mode === 'GASFREE' && (!view.gasFree.fees || view.gasFree.fees.stale) ? (
          <Notice tone="danger" icon="exceptions" role="alert">
            <strong>GasFree’s fees are not current.</strong> No deal can be priced on GasFree until the worker reads them again (RUNBOOKS gasfree).
          </Notice>
        ) : null}
        {trxMode ? (
        <KpiBand
          label="Network budget"
          items={[
            { key: 't', label: 'Traders’ deposits free', value: trx(fmt(sum('available'))), sub: `${trx(fmt(sum('held')))} held for open trades`, size: 'lg' },
            { key: 'p', label: 'Platform budget free', value: trx(platform.available), sub: 'the platform’s own mistakes', ...(platform.available.startsWith('-') ? { tone: 'danger' as const } : {}) },
            { key: 's', label: 'Sends in flight', value: String(live.length), sub: `${waiting} need approval · ${blocked} blocked`, ...(blocked > 0 ? { tone: 'danger' as const } : waiting > 0 ? { tone: 'warning' as const } : {}) },
            {
              key: 'f', label: 'One transfer costs', value: view.fees ? trx(view.fees.perSendQuotedTrx) : '—',
              sub: view.fees ? `priced · ${trx(view.fees.perSendHeldTrx)} held · energy ${view.fees.energyPriceSun} sun` : 'the chain has not been read',
              ...(feesStale ? { tone: 'warning' as const } : {}),
            },
            { key: 'r', label: 'TRX price', value: view.trxRate ? `${plainPrice(view.trxRate.usdtPerTrx)} USDT` : '—', sub: view.trxRate ? `${age(view.trxRate.effectiveAt, nowMs)} old · ${view.trxRate.source}` : 'publish one below', ...(priceStale ? { tone: 'warning' as const } : {}) },
          ]}
        />
        ) : null}

        {!view.hdAccount && allows(ctx.actor, 'custody:configure') ? (
          <Section title="Register the exchange’s HD wallet" hint="Once, before the first trade on the exchange’s own rails: run scripts/custody-seed.ts new (RUNBOOKS custody-seed), put the sealed seed in the worker’s secret and the account key in the web app’s environment, then register the two addresses it printed.">
            <RegisterHdWallet xpub={optionalEnv('INRP2P_CUSTODY_XPUB') ?? null} />
          </Section>
        ) : null}

        {!view.policy.autoSend ? (
          <Notice tone="danger" icon="lock" role="status">
            <strong>The signer is stopped.</strong> Nothing new is signed; transactions already on chain are still followed to their end. {view.policy.reason}
          </Notice>
        ) : null}
        {trxMode && (feesStale || priceStale) ? (
          <Notice tone="warning" icon="exceptions">
            <strong>{!view.fees ? 'The chain’s fees have never been read.' : priceStale ? 'The TRX price is missing or old.' : 'The chain’s fees were read over an hour ago.'}</strong> No quote is sent and no trade accepted while what a transfer costs cannot be stated.
          </Notice>
        ) : null}
        {trxMode && mismatch ? (
          <Notice tone="danger" icon="exceptions" role="alert">
            <strong>The budget wallet holds {trx(view.budgetWallet!.onChainTrx!)} on chain; the records say {trx(view.budgetWallet!.recordedTrx)}.</strong> Top-ups beyond what the chain shows are refused until this is understood.
          </Notice>
        ) : null}

        <Section title="Sends" count={live.length} hint={trxMode
            ? 'Every transfer the signer makes, with its transactions and the TRX it may draw. A send is signed once and its bytes are stored before broadcast; another is signed only after the chain proves the first can never land. A transfer that would draw more TRX than its cap waits for a person.'
            : 'Every transfer the signer makes out of a deal’s escrow, by a GasFree permit whose fee comes out of the deal’s own USDT. A permit is signed once and stored before GasFree sees it; another is signed only after the chain proves the first can never land. A fee above its cap waits for a person.'} flush>
          <SendsTable sends={view.sends} canApprove={allows(ctx.actor, 'chain_send:approve')} canCancel={allows(ctx.actor, 'chain_send:cancel')} canManage={allows(ctx.actor, 'network:manage')} me={ctx.actor.userId} />
        </Section>

        {trxMode ? (
        <>
        <Section title="Funders" count={view.funders.length} hint="TRX is prefunded: a trader’s deposit pays the transfers of its orders; the platform budget only its own mistakes." flush>
          <FundersTable funders={view.funders} />
        </Section>

        <Section title="Trades" hint="What each trade’s transfers held and burned: the TRX of its trader’s deposit." flush>
          <TradesNetworkTable trades={view.trades} />
        </Section>
        </>
        ) : null}

        {view.withdrawals.length > 0 ? (
          <Section title="Withdrawals" count={view.withdrawals.length} flush>
            <WithdrawalsTable withdrawals={view.withdrawals} canDecide={allows(ctx.actor, 'network_withdrawal:decide')} />
          </Section>
        ) : null}

        {trxMode && allows(ctx.actor, 'network:manage') ? (
          <>
            <Section title="TRX price" hint="What one TRX is worth in USDT. Quotes price the network fee with it.">
              <TrxPriceForm current={view.trxRate?.usdtPerTrx ?? null} />
            </Section>
            <Section title="Record a TRX deposit" hint={view.budgetWallet ? `A transfer into ${view.budgetWallet.address}. From a trader’s registered wallet it is that trader’s deposit; otherwise only the platform’s own top-up, said explicitly.` : 'No budget wallet is registered.'}>
              <DepositForm />
            </Section>
          </>
        ) : null}

        {trxMode && view.budgetWallet ? (
          <p className={d.meta}>
            Budget wallet on chain: {view.budgetWallet.onChainTrx ? trx(view.budgetWallet.onChainTrx) : 'not read yet'}
            {view.budgetWallet.observedAt ? ` (${dateTime(view.budgetWallet.observedAt)})` : ''} · records {trx(view.budgetWallet.recordedTrx)} · policy set {dateTime(view.policy.setAt)} <Chip tone="neutral">min net {view.policy.minNetMargin} INR</Chip>
          </p>
        ) : null}
      </PageBody>
    </Page>
  );
}
