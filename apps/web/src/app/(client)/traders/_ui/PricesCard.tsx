'use client';

import { useState } from 'react';
import type { TraderHome } from '@inrp2p/traders';
import { BlockCard } from './BlockCard.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

const keyOf = (b: TraderHome['blocks'][number]) => `${b.side}:${b.version}`;

/**
 * The trader's prices on one paper: what it buys USDT at and what it sells at, side by side, each with how it is set, the
 * order it takes and how it is paid. The paper's one Edit — or the board's Change, over the counter (`editSignal`) —
 * opens both sides in place.
 */
export function PricesCard({ home, editSignal, onEdit }: { home: TraderHome; editSignal: number; onEdit: () => void }) {
  // By side and version: a side saved elsewhere is drawn anew, closed, and must not leave the paper without its Edit.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const blocks = [...home.blocks].sort((a) => (a.side === 'BUY_USDT' ? -1 : 1));
  const editing = blocks.some((b) => open[keyOf(b)]);
  const buy = blocks.find((b) => b.side === 'BUY_USDT');
  const sell = blocks.find((b) => b.side === 'SELL_USDT');
  // The spread is a difference, not a rate: it can be nothing or below nothing, so it is set as plain rupees.
  const spread = buy?.rate && sell?.rate ? Number(sell.rate) - Number(buy.rate) : null;
  return (
    <section className={shell.card} id="prices" aria-labelledby="prices-title" data-prices="">
      <div className={shell.cardHead}>
        <h2 id="prices-title" className={shell.cardTitle}>
          Your prices
        </h2>
        {spread !== null ? (
          <span className={shell.muted}>
            {`${spread < 0 ? '−' : ''}₹${Math.abs(spread).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} between them on each USDT
          </span>
        ) : null}
        {home.canAct && !editing ? (
          <button type="button" className={shell.secondaryAction} data-size="sm" onClick={onEdit}>
            Edit
          </button>
        ) : null}
      </div>
      <div className={t.halves} data-count={blocks.length}>
        {blocks.map((b) => (
          <BlockCard key={keyOf(b)} block={b} canAct={home.canAct} upiReady={home.upiReady} editSignal={editSignal} onEditing={(v) => setOpen((o) => ({ ...o, [keyOf(b)]: v }))} />
        ))}
      </div>
    </section>
  );
}
