import { Money } from '@inrp2p/kernel';
import { HEALTH_CHECKS, allows, stateOf, usdtView } from '@inrp2p/desk';
import { operatorPage } from '../../../server/operator.ts';
import { nowOf } from '../_desk/reads.ts';
import { age, dateTime, usdt } from '../_desk/format.ts';
import { Chip, KpiBand, Meter, Notice, Page, PageBody, PageHeader, Section, Segmented } from '../_desk/ui.tsx';
import { BackfillsTable, CustodyTable, ProvidersTable, TransfersTable, WalletsTable } from './UsdtTables.tsx';
import d from '../_desk/desk.module.css';

export const dynamic = 'force-dynamic';

/** Below this many free pool addresses the desk is warned before SELL acceptance starts failing (D-02). */
const LOW_POOL_THRESHOLD = 20;

type Filter = 'all' | 'detected' | 'unattributed';

/**
 * USDT treasury (brief "USDT Treasury"): an operational position, not a wallet — for every exchange address, what
 * the chain shows and what could leave now beside how much of the trades' money is there (B2, D-16: the platform
 * holds no USDT of its own to pay with); the deposit-address pool every SELL trade depends on (D-02); the scanner's
 * own state, so "no new transfers" can be told apart from "broken"; and what the chain has produced.
 */
export default async function UsdtPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await operatorPage();
  const params = await searchParams;
  const filter: Filter = params.show === 'detected' || params.show === 'unattributed' ? params.show : 'all';
  const [view, now] = await Promise.all([usdtView(ctx.db, { transferLimit: 100 }), nowOf(ctx)]);
  const nowMs = new Date(now).getTime();

  const total = (values: readonly string[]) => values.reduce((acc, v) => acc.add(Money.parse(v, 'USDT')), Money.zero('USDT')).toDecimalString();
  const held = total(view.custody.map((p) => p.tradesMoney));
  const freeOnChain = total(view.custody.filter((p) => p.unusable === null).map((p) => p.freeOnChain));
  const unusable = view.custody.filter((p) => p.unusable !== null).length;
  const notSeen = view.custody.filter((p) => p.notSeenOnChain !== null).length;
  const canRefresh = allows(ctx.actor, 'custody:refresh_balance');

  const lagCheck = HEALTH_CHECKS.find((c) => c.id === 'scanner_lag_seconds')!;
  const lagSeconds = view.scanner?.lastRunAt ? Math.max(0, Math.floor((nowMs - new Date(view.scanner.lastRunAt).getTime()) / 1000)) : null;
  const scannerState = lagSeconds === null ? 'alarm' : stateOf(lagCheck, lagSeconds);
  const pool = view.pool;
  const poolTotal = pool.available + pool.assigned + pool.cooldown;
  const lowPool = pool.capability === 'POOL' && pool.available < LOW_POOL_THRESHOLD;
  const awaitingFinality = view.transfers.filter((t) => t.state === 'DETECTED').length;
  // A Security Reserve deposit or withdrawal belongs to a trader, not to a trade: attributed, never "unattributed".
  const unattributed = view.transfers.filter((t) => t.tradeRef === null && t.reserve === null && t.source === 'SCANNER').length;
  const transfers = filter === 'detected' ? view.transfers.filter((t) => t.state === 'DETECTED') : filter === 'unattributed' ? view.transfers.filter((t) => t.tradeRef === null && t.reserve === null) : view.transfers;

  return (
    <Page>
      <PageHeader
        section="usdt"
        meta={
          view.scanner ? (
            <>
              Scanner at block {view.scanner.lastScannedBlock} · solidified {view.scanner.lastSolidifiedBlock}
              {view.scanner.lastRunAt ? ` · last run ${dateTime(view.scanner.lastRunAt)}` : ''}
            </>
          ) : (
            'The scanner has not run yet.'
          )
        }
        badge={
          <Chip tone={scannerState === 'ok' ? 'success' : scannerState === 'warn' ? 'warning' : 'danger'} glyph={scannerState === 'ok' ? 'done' : 'partial'}>
            {scannerState === 'ok' ? 'Scanner live' : lagSeconds === null ? 'Scanner not running' : `Scanner ${age(view.scanner!.lastRunAt!, nowMs)} behind`}
          </Chip>
        }
      />
      <PageBody>
        <KpiBand
          label="Treasury position"
          items={[
            { key: 'h', icon: 'vault' as const, label: 'Held for deals', value: usdt(held), sub: 'USDT in escrow, not yet paid on', size: 'lg' },
            { key: 'f', icon: 'money' as const, label: 'Free on chain', value: usdt(freeOnChain), sub: 'what the chain shows, less what is leaving' },
            { key: 'u', icon: 'clock' as const, label: 'Readings too old', value: String(unusable), sub: `older than ${Math.round(view.maxObservationAgeSeconds / 60)} min, or missing`, ...(unusable > 0 ? { tone: 'warning' as const } : {}) },
            { key: 'p', icon: 'chain' as const, label: 'Addresses free', value: pool.capability === 'POOL' ? String(pool.available) : pool.capability === 'DERIVED' ? 'derived' : 'none', sub: `${pool.assigned} in use · ${pool.cooldown} resting`, ...(lowPool || pool.capability === 'UNSUPPORTED' ? { tone: 'danger' as const } : {}) },
            { key: 't', icon: 'pulse' as const, label: 'Not final yet', value: String(awaitingFinality), sub: `${unattributed} with no deal to match`, ...(unattributed > 0 ? { tone: 'warning' as const } : {}) },
          ]}
        />

        {view.scanner && view.scanner.lastComplete === false ? (
          <Notice tone="warning" icon="exceptions" role="status">
            <strong>The last scan could not prove its whole window read.</strong> The cursor stays below the gap until a run reads it:{' '}
            {view.scanner.lastIncompleteReason ?? 'no reason recorded'}
          </Notice>
        ) : null}

        {pool.capability === 'UNSUPPORTED' ? (
          <Notice tone="danger" icon="lock">
            <strong>Unique deposit addresses are not supported by the custody provider.</strong> SELL USDT acceptance is disabled; there is no fallback attribution by amount or sender.
          </Notice>
        ) : lowPool ? (
          <Notice tone="warning" icon="exceptions">
            <strong>Deposit addresses are running out:</strong> {pool.available} left, fewer than {LOW_POOL_THRESHOLD}. Add more at the custody provider before clients can no longer start selling.
          </Notice>
        ) : null}

        {notSeen > 0 ? (
          <Notice tone="danger" icon="exceptions" role="alert">
            <strong>
              {notSeen} {notSeen === 1 ? 'address shows' : 'addresses show'} less USDT on chain than the trades’ money recorded there.
            </strong>{' '}
            A reading taken just before a delivery catches up within a minute; a gap that survives a refresh is money that left outside the platform.
          </Notice>
        ) : null}

        <Section
          icon="vault"
          title="Where the USDT sits"
          count={view.custody.length}
          hint={`Every address the exchange holds USDT at, and what the chain last showed there. A payout or refund leaves an address only against a reading under ${Math.round(view.maxObservationAgeSeconds / 60)} minutes old — and only from the address holding that deal’s money.`}
          flush
        >
          <CustodyTable positions={view.custody} canRefresh={canRefresh} />
        </Section>

        <Section icon="wallet" title="Treasury wallets" count={view.wallets.length} hint="The exchange’s own wallets. Watched, never spent from here." flush>
          <WalletsTable wallets={view.wallets} />
        </Section>

        <Section
          icon="chain"
          title="Deposit addresses"
          hint={`A client selling USDT sends it to an address of its own, so a deposit is matched by address alone. ${pool.provider ?? 'No provider recorded'} · ${pool.capability === 'DERIVED' ? 'made per deal' : pool.capability === 'POOL' ? 'from a pool' : 'unsupported'} · TRC20`}
        >
          {poolTotal > 0 ? (
            <div className={d.stackTight}>
              <Meter
                label={`${pool.available} available, ${pool.assigned} assigned, ${pool.cooldown} cooling down`}
                parts={[
                  { value: (pool.assigned / poolTotal) * 100, tone: 'brand' },
                  { value: (pool.cooldown / poolTotal) * 100, tone: 'ink' },
                ]}
              />
              <span className={d.meta}>
                <strong>{pool.available}</strong> free · {pool.assigned} in use by open deals · {pool.cooldown} resting after use
              </span>
            </div>
          ) : (
            <Notice>No addresses have been imported yet.</Notice>
          )}
        </Section>

        <Section
          icon="network"
          title="Who reads the chain for us"
          count={view.providers.length}
          hint="A transfer is noticed through the first service that answers, and confirmed only when every one of them agrees."
          flush
        >
          <ProvidersTable providers={view.providers} />
        </Section>

        {view.backfills.length > 0 ? (
          <Section icon="document" title="Backfills" count={view.backfills.length} hint="Past blocks read again for one named address. The live scanner is not moved by them." flush>
            <BackfillsTable backfills={view.backfills} />
          </Section>
        ) : null}

        <Section
          icon="send"
          title="Transfers"
          count={transfers.length}
          hint="Every USDT transfer seen on chain, newest first. Only a final one confirms anything."
          actions={
            <Segmented
              label="Show"
              items={[
                { href: '/usdt', label: 'All', current: filter === 'all' },
                { href: '/usdt?show=detected', label: `Not final yet · ${awaitingFinality}`, current: filter === 'detected' },
                { href: '/usdt?show=unattributed', label: 'No deal matched', current: filter === 'unattributed' },
              ]}
            />
          }
          flush
        >
          <TransfersTable transfers={transfers} />
        </Section>
      </PageBody>
    </Page>
  );
}
