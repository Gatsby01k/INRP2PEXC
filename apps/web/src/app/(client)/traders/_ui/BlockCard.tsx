'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MAX_MARKET_OFFSET_BPS } from '@inrp2p/kernel';
import type { BlockView } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { amountField } from '../../../../components/amount-field.ts';
import { useCommand } from '../../../../components/useCommand.tsx';
import { clock } from '../../../../i18n/clock.ts';
import { updateBlockAction } from '../../../../server/actions/traders.ts';
import { Check, Chips, Field, Segmented, Select } from '../../_workspace/Field.tsx';
import { amountIn, plainRate, rate, sentence, typedAmount, typedRate } from './format.ts';
import { marketPreview, offsetText, parseOffsetBps } from './market.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

const RAILS = ['UPI', 'IMPS', 'NEFT', 'RTGS'] as const;
type Rail = (typeof RAILS)[number];
/** How long a firm offer stands: the trader re-confirms it after that — or, on a market rate, until it turns it off. */
const FIRM_CHOICES = [1, 4, 8, 24, 72, 168] as const;
const firmLabel = (h: number) => (h < 24 ? `${h} hour${h === 1 ? '' : 's'}` : h === 24 ? '1 day' : `${h / 24} days`);
type FirmChoice = 'keep' | 'off' | 'open' | `${(typeof FIRM_CHOICES)[number]}`;

const ISSUE_TEXT: Record<string, string> = {
  BLOCK_PAUSED: 'Paused: no orders on this side.',
  NO_RATE: 'Set your rate to receive orders on this side.',
  NO_LIMITS: 'Set the order size you take.',
  NO_CAPACITY: 'Nothing left on this side: completed and open orders used it up. Add some under Edit to take orders again.',
};

/** The percentage a market side is set at, as it is typed: "-0.30". */
const typedOffset = (bps: number | null) => (bps === null ? '0.00' : offsetText(bps).replace('%', '').replace('−', '-'));

/**
 * One side of the trader's prices: its rate and how it is set — against the market (ADR 0028) or a fixed number — the
 * order size it takes, and whether orders are taken for it at once. The paper's one Edit (`editSignal` counts the
 * presses) opens the side's form in place, from what is saved now. Editing is the trader's own, within INRP2P's
 * ceilings and never below what open orders hold, and it is quiet: no sound for a rate or a number.
 */
export function BlockCard({ block, canAct, upiReady = true, editSignal = 0, onEditing }: { block: BlockView; canAct: boolean; upiReady?: boolean; editSignal?: number; onEditing?: (editing: boolean) => void }) {
  const { run, busy, error, dialog, clearError } = useCommand();
  const [editing, setEditingState] = useState(false);
  const setEditing = (v: boolean) => {
    setEditingState(v);
    onEditing?.(v);
  };
  const [capacity, setCapacity] = useState(typedAmount(block.capacity));
  const [basis, setBasis] = useState<'MARKET' | 'FIXED'>(block.rateBasis);
  const [rateValue, setRate] = useState(typedRate(block.fixedRate ?? block.rate));
  const [offset, setOffset] = useState(typedOffset(block.marketOffsetBps));
  const [limitValue, setLimit] = useState(typedRate(block.rateLimit));
  const [minOrder, setMin] = useState(typedAmount(block.minOrder));
  const [maxOrder, setMax] = useState(typedAmount(block.maxOrder));
  const [active, setActive] = useState(block.status === 'ACTIVE');
  // Keep the offer as it stands; a number of hours (re)starts it from now; open lasts until the trader turns it off.
  const [firm, setFirm] = useState<FirmChoice>('keep');
  const [rails, setRails] = useState<readonly Rail[]>(block.rails);
  const buy = block.side === 'BUY_USDT';
  const side = buy ? 'Buy USDT' : 'Sell USDT';
  const currency = block.currency;
  const unit = currency === 'INR' ? '₹' : 'USDT';

  const reset = () => {
    setCapacity(typedAmount(block.capacity));
    setBasis(block.rateBasis);
    setRate(typedRate(block.fixedRate ?? block.rate));
    setOffset(typedOffset(block.marketOffsetBps));
    setLimit(typedRate(block.rateLimit));
    setMin(typedAmount(block.minOrder));
    setMax(typedAmount(block.maxOrder));
    setActive(block.status === 'ACTIVE');
    setFirm('keep');
    setRails(block.rails);
    clearError();
  };
  const offsetBps = parseOffsetBps(offset);
  const preview = basis === 'MARKET' ? marketPreview(block, offset, limitValue) : null;
  // A fixed rate cannot stay firm until turned off: the choice goes with it.
  const firmChoice: FirmChoice = basis === 'FIXED' && firm === 'open' ? 'keep' : firm;
  const save = async () => {
    const out = await run(`Save ${side}`, (key) =>
      updateBlockAction(
        {
          side: block.side,
          expectedVersion: block.version,
          capacity: capacity || '0',
          ...(basis === 'MARKET'
            ? { rateBasis: 'MARKET' as const, ...(offsetBps !== null ? { marketOffsetBps: offsetBps } : {}), rateLimit: limitValue.trim() || null }
            : { rateBasis: 'FIXED' as const, ...(rateValue ? { rate: rateValue } : {}) }),
          ...(minOrder ? { minOrder } : {}),
          ...(maxOrder ? { maxOrder } : {}),
          status: active ? 'ACTIVE' : 'PAUSED',
          ...(firmChoice === 'open' ? { firmOpenEnded: true } : firmChoice === 'off' ? { firmHours: 0 } : firmChoice === 'keep' ? {} : { firmHours: Number.parseInt(firmChoice, 10) }),
          rails,
        },
        key,
      ),
    );
    if (out.ok) setEditing(false);
  };

  // The paper's one Edit opens both sides, each from what is saved now. A side that is open already keeps what is typed in it.
  const seen = useRef(editSignal);
  useEffect(() => {
    if (!canAct || editSignal === seen.current) return;
    seen.current = editSignal;
    if (editing) return;
    reset();
    setEditing(true);
  }, [editSignal, canAct]);

  if (!editing) {
    const instant = block.firmOpenEnded ? 'On until you turn it off' : block.firmUntil ? `On until ${clock(block.firmUntil)}` : 'Off: you accept each one';
    return (
      <section className={t.half} aria-label={side}>
        <h3>
          {buy ? 'You buy at' : 'You sell at'}
          {block.status === 'ACTIVE' ? null : <span className={t.paused}>paused</span>}
        </h3>
        <p className={t.figure}>{block.rate ? plainRate(block.rate) : block.rateBasis === 'MARKET' ? 'Waiting for the market' : 'Not set'}</p>
        <dl className={w.fields}>
          <div className={w.field}>
            <dt>How it is set</dt>
            <dd>
              {block.rateBasis === 'MARKET' && block.marketOffsetBps !== null ? (
                <>
                  <span>Market {offsetText(block.marketOffsetBps)}</span>
                  {block.rateLimit ? <small>never {buy ? 'above' : 'below'} {rate(block.rateLimit)}</small> : null}
                </>
              ) : (
                'Fixed rate'
              )}
            </dd>
          </div>
          <div className={w.field}>
            <dt>One order</dt>
            <dd>{block.minOrder && block.maxOrder ? `${amountIn(currency, block.minOrder).replace(' USDT', '')} – ${amountIn(currency, block.maxOrder)}` : 'Not set'}</dd>
          </div>
          <div className={w.field}>
            <dt>Instant orders</dt>
            <dd>{instant}</dd>
          </div>
          <div className={w.field}>
            <dt>{buy ? 'You pay by' : 'You are paid by'}</dt>
            <dd>{block.rails.length > 0 ? block.rails.join(', ') : 'Not set'}</dd>
          </div>
        </dl>
        {!buy && !upiReady && block.rails.includes('UPI') ? (
          <p className={t.small}>
            UPI starts once you add a UPI ID on <Link href="/traders/settlement">Settlement details</Link>.
          </p>
        ) : null}
        {block.issues[0] ? (
          <p className={t.small} data-warn="">
            {block.issues[0] === 'NO_RATE' && block.rateBasis === 'MARKET' ? 'Waiting for the market rate: orders on this side resume the moment it is back.' : ISSUE_TEXT[block.issues[0]]}
          </p>
        ) : null}
        {dialog}
      </section>
    );
  }

  return (
    <section className={t.half} data-editing="" aria-label={side}>
      <h3>{buy ? 'You buy USDT' : 'You sell USDT'}</h3>
      <form
        className={t.form}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Segmented
          legend="Your rate"
          value={basis}
          onChange={setBasis}
          options={[
            { value: 'MARKET', label: 'Follow the market', detail: 'Binance P2P, ± your margin' },
            { value: 'FIXED', label: 'Fixed rate', detail: 'Until you change it' },
          ]}
        />
        {basis === 'MARKET' ? (
          <>
            <Field
              label="Your margin on the market"
              inputMode="decimal"
              autoComplete="off"
              value={offset}
              adornment="%"
              error={offsetBps === null ? `A percentage within ${MAX_MARKET_OFFSET_BPS / 100}% either way, like 0.30 or -0.25.` : null}
              hint={
                offsetBps !== null && preview
                  ? `Now ${rate(preview)}: the market’s ${rate(block.market!)} ${offsetText(offsetBps)}. It moves with the market.`
                  : 'The market rate is not here right now: this side takes no orders until it is.'
              }
              onChange={(e) => setOffset(e.target.value.replace(/[^0-9+\-−.,%]/g, '').slice(0, 7))}
            />
            <Field
              label={buy ? 'Never buy above (optional)' : 'Never sell below (optional)'}
              adornment="₹"
              hint={buy ? 'Your rate stops here, however high the market goes.' : 'Your rate stops here, however low the market goes.'}
              {...amountField('INR', limitValue, setLimit)}
            />
          </>
        ) : (
          <Field label="Rate, ₹ per USDT" adornment="₹" hint="Changing it withdraws any offer made at the old rate." {...amountField('INR', rateValue, setRate)} />
        )}
        <Field
          label={buy ? 'Rupees to buy with' : 'USDT to sell'}
          adornment={unit}
          hint={[
            'Every completed order uses it up.',
            /[1-9]/.test(block.held) ? `${amountIn(currency, block.held)} is held for open orders.` : null,
            block.limitMaxCapacity ? `INRP2P’s limit is ${amountIn(currency, block.limitMaxCapacity)}.` : null,
          ]
            .filter(Boolean)
            .join(' ')}
          {...amountField(currency, capacity, setCapacity)}
        />
        <div className={t.pair}>
          <Field label="Smallest order" adornment={unit} {...amountField(currency, minOrder, setMin)} />
          <Field label="Largest order" adornment={unit} {...(block.limitMaxOrder ? { hint: `INRP2P’s limit is ${amountIn(currency, block.limitMaxOrder)}` } : {})} {...amountField(currency, maxOrder, setMax)} />
        </div>
        <Chips legend={buy ? 'You pay clients by' : 'Clients pay you by'} options={RAILS} value={rails} onChange={setRails} />
        <Select
          label="Instant orders"
          value={firmChoice}
          onChange={(e) => setFirm(e.target.value as FirmChoice)}
          disabled={!active}
          hint="On, orders at your rate are filled at once, within your order sizes, without asking you each time."
        >
          <option value="keep">
            {block.firmOpenEnded && basis === 'MARKET' ? 'Keep: on until you turn it off' : block.firmUntil ? `Keep: on until ${clock(block.firmUntil)}` : 'Off: accept each order yourself'}
          </option>
          {basis === 'MARKET' && !block.firmOpenEnded ? <option value="open">On until I turn it off</option> : null}
          {FIRM_CHOICES.map((h) => (
            <option key={h} value={String(h)}>
              On for {firmLabel(h)}
            </option>
          ))}
          {block.firmUntil || block.firmOpenEnded ? <option value="off">Turn off</option> : null}
        </Select>
        <Check checked={active} onChange={setActive}>
          Take orders on this side
        </Check>
        <div className={t.keys} data-pair="">
          <button
            type="button"
            className={w.key}
            data-tone="paper"
            data-size="md"
            disabled={busy}
            onClick={() => {
              reset();
              setEditing(false);
            }}
          >
            Cancel
          </button>
          <button type="submit" className={w.key} data-size="md" disabled={busy || (basis === 'MARKET' && offsetBps === null)}>
            Save
          </button>
        </div>
        {error ? (
          <p className={shell.error} role="alert">
            {sentence(error)}
          </p>
        ) : null}
      </form>
      {dialog}
    </section>
  );
}
