'use client';

import { useMemo, useState } from 'react';
import type { DeskPriceView, DeskSummary } from '@inrp2p/traders';
import { groupAmountInput } from '@inrp2p/ui/format';
import { amountField } from '../../../../components/amount-field.ts';
import { useCommand } from '../../../../components/useCommand.tsx';
import w from '../../../../components/window/window.module.css';
import { setDeskPricesAction } from '../../../../server/actions/desks.ts';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { PriceBoard } from '../../_own/PriceBoard.tsx';
import { ShutterSwitch } from '../../_own/ShutterSwitch.tsx';
import t from '../../_own/papers.module.css';
import { Field, Options, Segmented, Switch } from '../../_workspace/Field.tsx';
import { useServerClock } from '../../exchange/useServerClock.ts';
import { DeskTabs } from '../_ui/DeskTabs.tsx';
import { DESK_SIDE, inr, percent, previewDeal, rate as rateText, rateGap, relative, sentence, usdt, usdtShort } from '../_ui/format.ts';
import shell from '../../shell.module.css';

type Direction = 'SELL_USDT' | 'BUY_USDT';
const BOTH = ['SELL_USDT', 'BUY_USDT'] as const;

interface Draft {
  /** Migration 0048: the side's rate on Traders as it is now (`SIDE`), or this page's own number (`OWN`). */
  basis: 'OWN' | 'SIDE';
  rate: string;
  min: string;
  max: string;
  live: boolean;
}

const HOURS = [
  { value: '6', label: '6 h' },
  { value: '12', label: '12 h' },
  { value: '24', label: '24 h' },
  { value: '72', label: '3 days' },
  { value: '168', label: '7 days' },
] as const;

const plainRate = (r: string) => {
  const [whole = '0', fraction = ''] = r.split('.');
  return `${whole}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
};
// A new price follows the side by default: one price for the trader, set once on Traders.
const draftOf = (p: DeskPriceView | null): Draft => ({
  basis: p?.basis ?? 'SIDE', rate: p && p.basis === 'OWN' && p.rate ? plainRate(p.rate) : '', min: p ? p.min.replace(/\.?0+$/, '') : '100',
  max: p ? p.max.replace(/\.?0+$/, '') : '10000', live: p?.live ?? true,
});
const offsetWords = (bps: number) => `${bps >= 0 ? '+' : '−'}${Math.trunc(Math.abs(bps) / 100)}.${String(Math.abs(bps) % 100).padStart(2, '0')}%`;
const clean = (v: string) => v.replace(/[^0-9.]/g, '');
/** A rate as it is being typed, printed only once it is one: a half-typed number is not a price. */
const shownRate = (r: string): string | null => {
  if (!/^\d+(\.\d{1,6})?$/.test(r) || Number(r) <= 0) return null;
  try {
    return rateText(r);
  } catch {
    return null;
  }
};

const EXAMPLE = '1000';

/**
 * Both sides of the desk's book on two papers: the rate, the smallest and largest deal, and whether the side is offered —
 * with what a client of an example size sends and receives at it, and what the desk gets. Over them is the desk's own
 * window with the board its clients read, lit as it is typed; its shutter is the page's one switch, prices live or off.
 */
export function PricesEditor({
  desk,
  pricing,
  canCommit,
}: {
  desk: DeskSummary;
  pricing: {
    prices: Readonly<Record<Direction, DeskPriceView | null>>; capacity: { SELL_USDT: string | null; BUY_USDT: string | null }; feeBps: number; networkFee: string | null; now: string;
    sides: Readonly<Record<Direction, { rate: string | null; basis: 'FIXED' | 'MARKET'; marketOffsetBps: number | null } | null>>;
  };
  canCommit: boolean;
}) {
  const now = useServerClock(pricing.now, false);
  const [drafts, setDrafts] = useState<Record<Direction, Draft>>({ SELL_USDT: draftOf(pricing.prices.SELL_USDT), BUY_USDT: draftOf(pricing.prices.BUY_USDT) });
  const [hours, setHours] = useState<(typeof HOURS)[number]['value']>('24');
  const { run, busy, error, dialog } = useCommand();
  const [saved, setSaved] = useState(false);

  const anyLive = BOTH.some((d) => pricing.prices[d]?.offered);
  const until = BOTH.map((d) => pricing.prices[d]).filter((p): p is DeskPriceView => p !== null && p.offered && p.validUntil !== null).map((p) => Date.parse(p.validUntil!)).sort()[0];
  const set = (d: Direction, patch: Partial<Draft>) => {
    setSaved(false);
    setDrafts((x) => ({ ...x, [d]: { ...x[d], ...patch } }));
  };

  // The rate a side is at: its Traders rate now when it follows it, else the number typed here.
  const rateOf = (d: Direction): string => (drafts[d].basis === 'SIDE' ? (pricing.sides[d]?.rate ?? '') : drafts[d].rate);
  const valid = (d: Direction) => {
    const x = drafts[d];
    const rateOk = x.basis === 'SIDE' ? pricing.sides[d] !== null : x.rate !== '' && Number(x.rate) > 0;
    return rateOk && x.min !== '' && x.max !== '' && Number(x.min) > 0 && Number(x.max) >= Number(x.min);
  };
  // A side is saved when it follows Traders (and the trader has that side) or has its own number.
  const sides = BOTH.filter((d) => (drafts[d].basis === 'SIDE' ? pricing.sides[d] !== null : drafts[d].rate !== ''));
  const canSave = canCommit && sides.length > 0 && sides.every(valid) && !busy;
  const anyOwn = sides.some((d) => drafts[d].basis === 'OWN');
  const crossed = Boolean(rateOf('SELL_USDT') && rateOf('BUY_USDT') && Number(rateOf('SELL_USDT')) >= Number(rateOf('BUY_USDT')));
  const spread = shownRate(rateOf('SELL_USDT')) && shownRate(rateOf('BUY_USDT')) && !crossed ? rateGap(rateOf('BUY_USDT'), rateOf('SELL_USDT')) : null;

  const save = async (liveOverride?: boolean) => {
    const list = (liveOverride === undefined ? sides : BOTH.filter((d) => pricing.prices[d] !== null)).map((d) => {
      const src = liveOverride === undefined ? drafts[d] : draftOf(pricing.prices[d]);
      return { direction: d, basis: src.basis, ...(src.basis === 'OWN' ? { rate: src.rate } : {}), min: src.min, max: src.max, live: liveOverride ?? src.live };
    });
    if (list.length === 0) return;
    const out = await run(liveOverride === undefined ? 'Save prices' : liveOverride ? 'Prices live' : 'Prices off', (key) => setDeskPricesAction({ prices: list, validForHours: Number(hours) }, key));
    if (out.ok) {
      setSaved(true);
      if (liveOverride !== undefined) setDrafts((x) => ({ SELL_USDT: { ...x.SELL_USDT, live: liveOverride }, BUY_USDT: { ...x.BUY_USDT, live: liveOverride } }));
    }
  };

  const examples = useMemo(
    () =>
      Object.fromEntries(
        BOTH.map((d) => {
          const r = drafts[d].basis === 'SIDE' ? (pricing.sides[d]?.rate ?? '') : drafts[d].rate;
          return [d, r ? previewDeal({ direction: d, fixedSide: 'BASE', amount: EXAMPLE, rate: r, feeBps: pricing.feeBps, networkFee: pricing.networkFee }) : null];
        }),
      ) as Record<Direction, ReturnType<typeof previewDeal>>,
    [drafts, pricing.feeBps, pricing.sides, pricing.networkFee],
  );

  return (
    <>
      <OwnFront
        title="Prices"
        name={desk.displayName}
        deskNo={desk.no}
        shut={!anyLive}
        slim
        says={!anyLive ? 'Your prices are off' : desk.status === 'LIVE' ? 'Prices live' : 'Your prices are set'}
        sub={
          !anyLive
            ? 'Your page shows no prices. Links you send still carry their own rate.'
            : desk.status !== 'LIVE'
              ? desk.status === 'DRAFT'
                ? 'Clients get them once you take your desk live.'
                : 'Your desk takes no deals now: clients get them when it does again.'
              : until
                ? `They stand for ${relative(until, now).replace('in ', '')} more.${spread ? ` You keep ${spread} between them on each USDT.` : ''}`
                : `Whoever opens your page is priced at once.${spread ? ` You keep ${spread} between them on each USDT.` : ''}`
        }
        keys={<ShutterSwitch on={anyLive} label="Prices live" up="On" down="Off" disabled={!canCommit || busy || (pricing.prices.SELL_USDT === null && pricing.prices.BUY_USDT === null)} onToggle={() => void save(!anyLive)} />}
        board={
          <PriceBoard
            label="Your board"
            prices={BOTH.map((d) => {
              const x = drafts[d];
              const shown = shownRate(rateOf(d));
              const size = x.min && x.max ? `${groupAmountInput(x.min, 'USDT')} – ${groupAmountInput(x.max, 'USDT')} USDT a deal` : null;
              return { label: d === 'SELL_USDT' ? 'You buy at' : 'You sell at', figure: shown ? shown.replace('₹', '') : null, none: 'No price', off: !x.live, note: x.live ? size : 'not offered' };
            })}
          />
        }
        rail={<DeskTabs />}
      />
      <main className={shell.main}>
        <div className={t.sides} data-count="2">
          {BOTH.map((d) => {
            const x = drafts[d];
            const ex = examples[d];
            const priced = ex && typeof ex !== 'string' ? ex : null;
            const capacity = pricing.capacity[d];
            const side = pricing.sides[d];
            const sells = d === 'BUY_USDT';
            return (
              <section key={d} className={shell.card} aria-labelledby={`side-${d}`}>
                <div className={shell.cardHead} data-middle="">
                  <h2 id={`side-${d}`} className={shell.cardTitle}>
                    {DESK_SIDE[d].you}
                  </h2>
                  <Switch checked={x.live} label={`Offer: ${DESK_SIDE[d].you}`} disabled={!canCommit} onChange={(next) => set(d, { live: next })} />
                </div>
                <div className={t.form}>
                  <Options<'SIDE' | 'OWN'>
                    legend="Your price"
                    value={x.basis}
                    disabled={!canCommit}
                    onChange={(basis) => set(d, { basis })}
                    options={[
                      {
                        value: 'SIDE',
                        label: 'As on Traders',
                        detail: side
                          ? side.rate
                            ? `${rateText(side.rate)} now${side.basis === 'MARKET' && side.marketOffsetBps !== null ? `, market ${offsetWords(side.marketOffsetBps)}` : ''}`
                            : 'No rate on Traders right now'
                          : 'You do not offer this side',
                      },
                      { value: 'OWN', label: 'Own price', detail: 'A number for this page' },
                    ]}
                  />
                  {x.basis === 'OWN' ? (
                    <Field label="Rate, ₹ per USDT" inputMode="decimal" adornment="₹" value={x.rate} placeholder={sells ? '105.40' : '104.60'} onChange={(e) => set(d, { rate: clean(e.target.value) })} disabled={!canCommit} />
                  ) : null}
                  <div className={t.pair}>
                    <Field label="Smallest deal" adornment="USDT" {...amountField('USDT', x.min, (min) => set(d, { min }))} disabled={!canCommit} />
                    <Field label="Largest deal" adornment="USDT" {...amountField('USDT', x.max, (max) => set(d, { max }))} disabled={!canCommit} error={x.min && x.max && Number(x.max) < Number(x.min) ? 'Below the smallest deal.' : null} />
                  </div>
                  {priced ? (
                    <dl className={w.fields} aria-label={`A client deal of ${EXAMPLE} USDT`}>
                      <Row label={sells ? `A client buying ${usdt(EXAMPLE)} pays` : `A client selling ${usdt(EXAMPLE)} gets`}>{inr(priced.clientInr.toDecimalString())}</Row>
                      <Row label={sells ? (priced.networkFeeBase ? 'You put in escrow, at most' : 'You put in escrow') : priced.networkFeeBase ? 'You receive at least' : 'You receive'}>
                        {usdt(priced.routeBase!.toDecimalString())}
                      </Row>
                      <Row label={`INRP2P fee, ${percent(pricing.feeBps)}`}>{usdt(priced.platformFeeBase.toDecimalString())}</Row>
                      {priced.networkFeeBase ? <Row label="Network, in USDT">{usdt(priced.networkFeeBase.toDecimalString())}</Row> : null}
                    </dl>
                  ) : null}
                  <p className={t.under}>
                    {capacity === null ? 'You do not offer this side on Traders.' : sells ? `You can deliver up to ${usdtShort(capacity)} right now.` : `You can pay up to ${inr(capacity)} right now.`}
                  </p>
                </div>
              </section>
            );
          })}
        </div>
      </main>
      <aside className={shell.aside} aria-label="Save your prices">
        <section className={shell.card}>
          <h2 className={shell.cardTitle}>Put them on your page</h2>
          {anyOwn ? <Segmented legend="Hold own prices for" value={hours} onChange={setHours} options={HOURS} /> : null}
          <p className={t.under}>
            {anyOwn
              ? 'An own price switches itself off when its time runs out, so your page never deals at a price you forgot.'
              : 'Prices as on Traders need no renewing: change them once, there, for both.'}
          </p>
          {crossed ? (
            <p className={shell.info} data-tone="warning">
              You would pay {rateText(rateOf('SELL_USDT'))} for USDT and sell it for {rateText(rateOf('BUY_USDT'))}, at or below what you pay.
            </p>
          ) : null}
          {error ? (
            <p className={shell.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
          <button type="button" className={w.key} disabled={!canSave} aria-busy={busy || undefined} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save prices'}
          </button>
          {saved ? (
            <p className={t.under} role="status">
              Saved. Clients see them now.
            </p>
          ) : null}
          {!canCommit ? <p className={t.under}>Someone who can accept quotes for your account sets prices.</p> : null}
        </section>
      </aside>
      {dialog}
    </>
  );
}

function Row({ label, children }: { label: string; children: string }) {
  return (
    <div className={w.field}>
      <dt>{label}</dt>
      <dd className={w.num}>{children}</dd>
    </div>
  );
}
