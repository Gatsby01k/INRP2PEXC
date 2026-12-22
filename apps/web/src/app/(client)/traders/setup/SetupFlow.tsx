'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Money } from '@inrp2p/kernel';
import type { BlockView, TraderHome } from '@inrp2p/traders';
import { amountField } from '../../../../components/amount-field.ts';
import { useCommand } from '../../../../components/useCommand.tsx';
import { setUpTradingAction } from '../../../../server/actions/traders.ts';
import w from '../../../../components/window/window.module.css';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { PriceBoard } from '../../_own/PriceBoard.tsx';
import { Check, Field, Segmented } from '../../_workspace/Field.tsx';
import { amountIn, plainRate, rate, sentence, usdt } from '../_ui/format.ts';
import { levelAsk } from '../_ui/levels.ts';
import { frameOfTrader } from '../_ui/TraderFront.tsx';
import { marketPreview, offsetText, parseOffsetBps } from '../_ui/market.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

type Choice = 'MARKET' | 'P20' | 'P50' | 'OTHER';

/**
 * The shortcuts a side's rate starts from (ADR 0028). A side buying USDT is chosen for paying more, a side selling it for
 * asking less: the shortcuts lean the way that brings orders, and "Other" takes any percentage within ten either way.
 */
const PRESETS: Record<BlockView['side'], Record<Exclude<Choice, 'OTHER'>, number>> = {
  BUY_USDT: { MARKET: 0, P20: 20, P50: 50 },
  SELL_USDT: { MARKET: 0, P20: -20, P50: -50 },
};

const SIDE_TEXT = {
  BUY_USDT: {
    title: 'Buy USDT · you pay INR',
    market: 'the market’s bid',
    lean: 'The more you pay, the more orders come to you.',
    capacity: 'INR you can provide',
  },
  SELL_USDT: {
    title: 'Sell USDT · you are paid INR',
    market: 'the market’s ask',
    lean: 'The less you ask, the more orders come to you.',
    capacity: 'USDT you can provide',
  },
} as const;

interface Draft {
  choice: Choice;
  other: string;
  capacity: string;
  min: string;
  max: string;
}

const isAmount = (v: string) => /[1-9]/.test(v);

/** A starting figure the trader can take as it is: its own if set, else what it applied with, within INRP2P's ceiling. */
function startAt(currency: 'INR' | 'USDT', own: string | null, applied: string | null, ceiling: string | null, fallback: string): string {
  const pick = own && isAmount(own) ? own : applied && isAmount(applied) ? applied : fallback;
  if (!ceiling || !isAmount(pick)) return pick;
  return Money.parse(pick, currency).minor > Money.parse(ceiling, currency).minor ? ceiling : pick;
}

function draftOf(b: BlockView, home: TraderHome): Draft {
  const buy = b.side === 'BUY_USDT';
  const a = home.application;
  const offset = b.rateBasis === 'MARKET' ? b.marketOffsetBps : null;
  const preset = Object.entries(PRESETS[b.side]).find(([, bps]) => bps === offset)?.[0] as Choice | undefined;
  const capacity = startAt(b.currency, isAmount(b.capacity) ? b.capacity : null, buy ? (a?.dailyInr ?? null) : (a?.dailyUsdt ?? null), b.limitMaxCapacity, '');
  return {
    choice: offset === null ? 'P20' : (preset ?? 'OTHER'),
    other: offset === null ? '' : offsetText(offset).replace('%', '').replace('−', '-'),
    capacity: capacity.replace(/\.0+$/, ''),
    min: (b.minOrder ?? (buy ? '1000' : '10')).replace(/\.0+$/, ''),
    max: startAt(b.currency, b.maxOrder, buy ? (a?.typicalInr ?? null) : (a?.typicalUsdt ?? null), b.limitMaxOrder, capacity).replace(/\.0+$/, ''),
  };
}

const offsetOf = (side: BlockView['side'], d: Draft): number | null => (d.choice === 'OTHER' ? parseOffsetBps(d.other) : PRESETS[side][d.choice]);

function compare(currency: 'INR' | 'USDT', a: string, b: string): number | null {
  try {
    const x = Money.parse(a, currency).minor;
    const y = Money.parse(b, currency).minor;
    return x === y ? 0 : x < y ? -1 : 1;
  } catch {
    return null;
  }
}

/** What is wrong with a side's draft, in words, or null when it can be saved. */
function problemOf(b: BlockView, d: Draft): string | null {
  if (offsetOf(b.side, d) === null) return 'Your rate: a percentage within 10% either way, like 0.30 or -0.25.';
  if (!isAmount(d.capacity)) return `Say how much ${b.currency} you can provide.`;
  if (!isAmount(d.min) || !isAmount(d.max)) return 'Say the smallest and the largest order you take.';
  if (compare(b.currency, d.min, d.max) === 1) return 'The smallest order is larger than the largest.';
  return null;
}

/**
 * The first start, on one screen (ADR 0028): each side the trader applied for, with its rate against the market — a
 * shortcut or its own percentage, and what it comes to now — how much it can provide and the order size it takes; then its
 * offer firm while it is online, and going online. Everything starts from what it applied with, so most traders only
 * look and press the one button.
 */
export function SetupFlow({ home, name }: { home: TraderHome; name: string }) {
  const router = useRouter();
  const { run, busy, error, dialog } = useCommand();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(home.blocks.map((b) => [b.side, draftOf(b, home)])));
  const [instant, setInstant] = useState(true);
  const [online, setOnline] = useState(!home.available);
  const set = (side: string, change: Partial<Draft>) => setDrafts((all) => ({ ...all, [side]: { ...all[side]!, ...change } }));
  const problems = home.blocks.map((b) => problemOf(b, drafts[b.side]!));
  const ready = problems.every((p) => p === null) && home.canAct;

  const save = async () => {
    const out = await run(online ? 'Start taking orders' : 'Save your prices', (key) =>
      setUpTradingAction(
        {
          sides: home.blocks.map((b) => {
            const d = drafts[b.side]!;
            return { side: b.side, expectedVersion: b.version, capacity: d.capacity, marketOffsetBps: offsetOf(b.side, d)!, minOrder: d.min, maxOrder: d.max };
          }),
          instant,
          goOnline: online && !home.available,
        },
        key,
      ),
    );
    if (out.ok) router.push('/traders');
  };

  // Each side as it reads now: its offset on the market, and the rate that comes to while the market is read.
  const sides = home.blocks.map((b) => {
    const d = drafts[b.side]!;
    const bps = offsetOf(b.side, d);
    return { b, d, bps, preview: bps === null ? null : marketPreview(b, d.choice === 'OTHER' ? d.other : String(bps / 100), '') };
  });

  return (
    <form
      className={t.whole}
      aria-label="Set your prices"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void save();
      }}
    >
      {/* The prices as they stand while the form is filled, on the board they will be read from. */}
      <OwnFront
        title="Set your prices"
        name={home.desk?.name ?? name}
        deskNo={home.desk?.no ?? null}
        frame={frameOfTrader(home)}
        shut={!home.available}
        slim
        says="Set your two prices"
        sub="They follow the market by your own margin, day and night."
        board={
          <PriceBoard
            label="Your board"
            prices={sides.map(({ b, bps, preview }) => ({
              label: b.side === 'BUY_USDT' ? 'You buy at' : 'You sell at',
              figure: preview ? plainRate(preview) : null,
              none: 'Waiting for the market',
              note: bps === null ? 'set your percentage' : bps === 0 ? `exactly ${SIDE_TEXT[b.side].market}` : `${offsetText(bps)} on ${SIDE_TEXT[b.side].market}`,
            }))}
          />
        }
      />
      <main className={shell.main}>
        <div className={t.sides} data-count={sides.length}>
          {sides.map(({ b, d, bps, preview }, i) => {
            const x = SIDE_TEXT[b.side];
            const unit = b.currency === 'INR' ? '₹' : 'USDT';
            const presets = PRESETS[b.side];
            return (
              <section key={b.side} className={shell.card} aria-labelledby={`setup-${b.side}`} data-side={b.side}>
                <h2 id={`setup-${b.side}`} className={shell.cardTitle}>
                  {x.title}
                </h2>
                <div className={t.form}>
                  <Segmented<Choice>
                    legend="Your rate against the market"
                    value={d.choice}
                    onChange={(choice) => set(b.side, { choice })}
                    options={[
                      { value: 'MARKET', label: 'Market', detail: 'the rate itself' },
                      { value: 'P20', label: offsetText(presets.P20), detail: b.side === 'BUY_USDT' ? 'pay a bit more' : 'ask a bit less' },
                      { value: 'P50', label: offsetText(presets.P50), detail: 'more orders' },
                      { value: 'OTHER', label: 'Other', detail: 'your own %' },
                    ]}
                  />
                  {d.choice === 'OTHER' ? (
                    <Field
                      label="Your percentage"
                      inputMode="decimal"
                      autoComplete="off"
                      value={d.other}
                      onChange={(e) => set(b.side, { other: e.target.value.replace(/[^0-9+\-−.,%]/g, '').slice(0, 7) })}
                      adornment="%"
                      error={d.other && parseOffsetBps(d.other) === null ? 'A percentage within 10% either way, like 0.30 or -0.25.' : null}
                    />
                  ) : null}
                  <p className={t.under} aria-live="polite">
                    {preview && bps !== null ? (
                      <>
                        <strong>{rate(preview)}</strong> now: {x.market} {rate(b.market!)} {offsetText(bps)}. {x.lean}
                      </>
                    ) : (
                      <>No market rate right now. Your rate shows, and orders come, the moment there is one. {x.lean}</>
                    )}
                  </p>
                  <Field
                    label={x.capacity}
                    {...amountField(b.currency, d.capacity, (capacity) => set(b.side, { capacity }))}
                    adornment={unit}
                    hint={`${b.limitMaxCapacity ? `INRP2P’s limit is ${amountIn(b.currency, b.limitMaxCapacity)}. ` : ''}Every completed order uses it up. Top it up any time.`}
                  />
                  <div className={t.pair}>
                    <Field label="Smallest order" {...amountField(b.currency, d.min, (min) => set(b.side, { min }))} adornment={unit} />
                    <Field
                      label="Largest order"
                      {...amountField(b.currency, d.max, (max) => set(b.side, { max }))}
                      adornment={unit}
                      {...(b.limitMaxOrder ? { hint: `INRP2P’s limit is ${amountIn(b.currency, b.limitMaxOrder)}.` } : {})}
                    />
                  </div>
                  {problems[i] && (d.capacity || d.min || d.max) ? <p className={shell.error}>{problems[i]}</p> : null}
                </div>
              </section>
            );
          })}
        </div>
      </main>
      <aside className={shell.aside} aria-label="Open your window">
        <section className={shell.card}>
          <h2 className={shell.cardTitle}>{home.available ? 'Save your prices' : 'Open your window'}</h2>
          <div>
            <Check checked={instant} onChange={setInstant}>
              Fill orders at once while I am online
              <small>At your rate and within your limits. Off, you accept each one yourself.</small>
            </Check>
            {home.available ? null : (
              <Check checked={online} onChange={setOnline}>
                Go online now
                <small>Close it any time. Orders already started carry on.</small>
              </Check>
            )}
          </div>
          <div className={t.keys} data-stack="">
            <button type="submit" className={w.key} disabled={!ready || busy} aria-busy={busy || undefined}>
              {online && !home.available ? 'Start taking orders' : 'Save my prices'}
            </button>
            <Link className={shell.textAction} href="/traders">
              Later
            </Link>
          </div>
          {error ? (
            <p className={shell.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
          {/* ADR 0024/0040: the size of a deal the trader can be sent now is its level's, not only its own largest order. */}
          {home.limits ? (
            <p className={t.under}>
              One deal up to {usdt(home.limits.maxDeal)} for now, whatever your largest order
              {home.limits.next && (home.limits.next.deals > 0 || home.limits.next.days > 0) ? `: more after ${levelAsk(home.limits.next.deals, home.limits.next.days)}` : ''}
              , or with a <Link href="/traders/reserve">reserve</Link>.
            </p>
          ) : null}
          <p className={t.under}>A fixed rate, a bound it never passes or fewer ways to pay: on Traders, under Your prices.</p>
        </section>
      </aside>
      {dialog}
    </form>
  );
}
