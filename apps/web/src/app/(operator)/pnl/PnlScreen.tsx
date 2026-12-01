'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Money } from '@inrp2p/kernel';
import type { PnlPage, PnlRow } from '@inrp2p/desk';
import { Button } from '@inrp2p/ui';
import { Cell, type Column, DataTable } from '../_desk/DataTable.tsx';
import { TextField } from '../_desk/fields.tsx';
import { dateTime, inr, isNegative, marginNegative, marginText, rate, signedUsdt, usdt } from '../_desk/format.ts';
import { Icon } from '../_desk/icons.tsx';
import { Empty, Notice, Side } from '../_desk/ui.tsx';
import d from '../_desk/desk.module.css';
import { MarkArt } from '../../../components/MarkArt.tsx';
import p from './pnl.module.css';

/**
 * Realized and expected, side by side and never added (FI-43, brief "P&L").
 *
 * The headline is what the ledger says INRP2P earned in the period, in USDT (a P2P deal's rupees are one amount and earn
 * nothing, ADR 0019); open trades' expected margin sits apart, labelled
 * as a forecast. The reconciliation line is the part worth keeping: the ledger's realized total beside the same
 * total summed from the completed trades, so a page that has drifted from the books says so on its own face.
 */
/** Earned as a share of the volume, to the hundredth of a percent; exact integer arithmetic, never a float. */
const earnedShare = (earned: string, volume: string): string => {
  const v = Money.parse(volume, 'USDT').minor;
  if (v <= 0n) return '—';
  const bps = (Money.parse(earned, 'USDT').minor * 10_000n) / v;
  const abs = bps < 0n ? -bps : bps;
  return `${bps < 0n ? '−' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}%`;
};

export function PnlScreen({ view, canExport }: { view: PnlPage; canExport: boolean }) {
  const router = useRouter();
  const [from, setFrom] = useState(view.period.from);
  const [to, setTo] = useState(view.period.to);
  const realized = view.rows.filter((r) => r.kind === 'realized');
  const expected = view.rows.filter((r) => r.kind === 'expected');
  const s = view.summary;

  const columns: Column<PnlRow>[] = [
    {
      key: 'ref',
      header: 'Trade',
      render: (r) => (
        <Cell
          main={
            <Link href={`/orders/${encodeURIComponent(r.tradeRef)}`} className={d.link}>
              {r.tradeRef}
            </Link>
          }
          sub={r.clientName}
        />
      ),
    },
    { key: 'side', header: 'Side', render: (r) => <Side direction={r.direction} /> },
    { key: 'at', header: 'When', render: (r) => <span className={d.num}>{dateTime(r.at)}</span> },
    { key: 'base', header: 'USDT', align: 'right', render: (r) => usdt(r.base, { unit: false }) },
    { key: 'inr', header: 'INR', align: 'right', render: (r) => inr(r.inr) },
    { key: 'client', header: 'Client rate', align: 'right', render: (r) => rate(r.clientRate) },
    { key: 'route', header: 'Trader’s rate', align: 'right', render: (r) => <span className={d.muted}>{rate(r.routeRate)}</span> },
    {
      key: 'margin',
      header: 'Margin',
      align: 'right',
      render: (r) => (
        <span className={marginNegative(r.margin, r.marginUsdt) ? d.negative : r.kind === 'realized' ? d.positive : d.secondary}>
          {marginText(r.margin, r.marginUsdt)}
          {r.kind === 'expected' ? <span className={p.kind}> expected</span> : null}
        </span>
      ),
    },
  ];

  return (
    <div className={d.stack}>
      <div className={p.controls}>
        <form
          className={p.range}
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/pnl?from=${from}&to=${to}`);
          }}
        >
          <TextField label="From" type="date" value={from} onChange={setFrom} />
          <TextField label="To" type="date" value={to} onChange={setTo} />
          <Button type="submit" intent="secondary" size="sm">
            Show
          </Button>
        </form>
        {canExport ? (
          <div className={p.exports}>
            <span className={d.meta}>Export this period</span>
            {(['trades', 'ledger', 'receipts'] as const).map((kind) => (
              <a key={kind} className={p.exportLink} href={`/api/exports/${kind}?from=${view.period.from}&to=${view.period.to}`} download>
                <Icon name="arrowDown" size={12} />
                {kind} CSV
              </a>
            ))}
          </div>
        ) : null}
      </div>

      {/* What the period earned, on the mark's orange — and beside it, set apart, what the open deals would add. */}
      <section className={p.stage} aria-label="Realized in the period">
        <MarkArt className={p.stageArt} stages={3} hub={false} />
        <div className={p.stageMain}>
          <span className={p.stageEyebrow}>Earned in the period</span>
          <span className={p.monument} {...(isNegative(s.realizedMarginUsdt, 'USDT') ? { 'data-negative': '' } : {})}>
            {signedUsdt(s.realizedMarginUsdt)}
          </span>
          <span className={p.stageNote}>Margin and desks’ fees, less the network — counted from the ledger.</span>
          <div className={p.pills}>
            <span className={p.glass}>
              <b>{usdt(s.completedVolume)}</b> completed volume
            </span>
            <span className={p.glass}>
              <b>{s.completedTrades}</b> deal{s.completedTrades === 1 ? '' : 's'} completed
            </span>
            <span className={p.glass}>
              <b>{earnedShare(s.realizedMarginUsdt, s.completedVolume)}</b> of the volume
            </span>
          </div>
        </div>
        <dl className={p.expected} aria-label="Open trades, expected">
          <dt>Still open · expected, not earned yet</dt>
          <dd className={p.expectedValue}>{signedUsdt(s.openExpectedMarginUsdt)}</dd>
          <dd className={p.expectedSub}>
            across {s.openTrades} open deal{s.openTrades === 1 ? '' : 's'} — a forecast, never added to the figure beside it
          </dd>
        </dl>
      </section>
      <Notice>A deal’s network pays GasFree at cost, out of the USDT it carries. What is left of that counts as earned until the deal’s address is swept, which it pays for.</Notice>

      <div data-testid="ledger-check" role="status">
        {view.ledgerCheck.agrees ? (
          <Notice tone="success" icon="check">
            Ledger and trades agree on what completed deals posted: {signedUsdt(view.ledgerCheck.ledgerUsdt)}.
          </Notice>
        ) : (
          <Notice tone="danger" icon="exceptions">
            <strong>Completed deals do not reconcile:</strong> the ledger has {signedUsdt(view.ledgerCheck.ledgerUsdt)}, the completed trades sum to {signedUsdt(view.ledgerCheck.tradesUsdt)}. Treat
            this page as unreliable until it is explained.
          </Notice>
        )}
      </div>

      <section className={p.table} aria-label="Trades">
        {view.rows.length === 0 ? (
          <Empty icon="earnings" title="Nothing in this period" body="No deal completed and none is open. Widen the dates to see more." />
        ) : (
          <DataTable<PnlRow>
            caption="Trades"
            label="Trades"
            columns={columns}
            groups={[
              { key: 'realized', title: 'Realized · completed in the period', rows: realized },
              { key: 'expected', title: 'Expected · still open', rows: expected },
            ]}
            rowKey={(r) => r.tradeRef}
            onOpen={(r) => router.push(`/orders/${encodeURIComponent(r.tradeRef)}`)}
            dim={(r) => r.kind === 'expected'}
          />
        )}
      </section>
    </div>
  );
}
