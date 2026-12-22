'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { DeskPriceView } from '@inrp2p/traders';
import { amountField } from '../../../../components/amount-field.ts';
import { useCommand } from '../../../../components/useCommand.tsx';
import { Tick } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import { createDeskDealLinkAction } from '../../../../server/actions/desks.ts';
import { CopyIcon, useCopy } from '../../_deal/Copy.tsx';
import t from '../../_own/papers.module.css';
import { Field, Segmented } from '../../_workspace/Field.tsx';
import { Sheet } from '../../_workspace/Sheet.tsx';
import { inr, percent, previewDeal, rate as rateText, sentence, usdt } from './format.ts';
import shell from '../../shell.module.css';

type Direction = 'SELL_USDT' | 'BUY_USDT';
type Priced = Exclude<ReturnType<typeof previewDeal>, string | null>;

/** "104.600000" → "104.60": the rate as a person types it. */
function plainRate(r: string | undefined): string {
  if (!r) return '';
  const [whole = '0', fraction = ''] = r.split('.');
  return `${whole}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
}

const VALIDITY = [
  { value: '15', label: '15 min' },
  { value: '60', label: '1 hour' },
  { value: '1440', label: '1 day' },
  { value: '10080', label: '7 days' },
] as const;

/**
 * A deal for one client, made in one sheet and sent as a link: which way, how much, at what rate, for how long — with
 * what each side sends and receives, and INRP2P's fee, worked out as the quote will price it. Then the link, ready to
 * paste into the chat the client is already in.
 */
export function NewDealSheet({
  deskName,
  feeBps,
  networkFee,
  prices,
  status,
  canCommit,
}: {
  deskName: string;
  feeBps: number;
  networkFee: string | null;
  prices: Readonly<Record<Direction, DeskPriceView | null>>;
  status: string;
  canCommit: boolean;
}) {
  const live = status === 'LIVE';
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<Direction>(prices.SELL_USDT ? 'SELL_USDT' : 'BUY_USDT');
  const [fixedSide, setFixedSide] = useState<'BASE' | 'QUOTE'>('BASE');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState(plainRate(prices[direction]?.rate ?? undefined));
  const [minutes, setMinutes] = useState<(typeof VALIDITY)[number]['value']>('60');
  const [note, setNote] = useState('');
  const [made, setMade] = useState<{ url: string; ref: string; expiresAt: string } | null>(null);
  const { run, busy, error, clearError, dialog } = useCommand();

  const deal = useMemo(() => previewDeal({ direction, fixedSide, amount, rate, feeBps, networkFee }), [direction, fixedSide, amount, rate, feeBps, networkFee]);
  const priced = deal !== null && typeof deal !== 'string' ? deal : null;
  const sells = direction === 'SELL_USDT';

  const reset = () => {
    setMade(null);
    setAmount('');
    setNote('');
    clearError();
  };

  const pickDirection = (next: Direction) => {
    setDirection(next);
    setRate(prices[next]?.rate ? plainRate(prices[next]!.rate!) : rate);
  };

  const submit = async () => {
    if (!priced) return;
    const out = await run(`Deal link for ${note || 'a client'}`, (key) =>
      createDeskDealLinkAction({ direction, fixedSide, amount: amount.trim(), rate: rate.trim(), validMinutes: Number(minutes), note: note.trim() || null }, key),
    );
    if (out.ok) setMade(out.result);
  };

  return (
    <>
      <button type="button" className={w.key} data-tone="black" data-size="sm" onClick={() => setOpen(true)}>
        New deal
      </button>
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          reset();
        }}
        locked={busy}
        eyebrow="New deal"
        title={made ? 'Your link is ready' : 'A deal for one client'}
        description={made ? undefined : 'Set the terms and send the link. The first client to open it and sign in takes the deal at exactly this rate.'}
        footer={
          made ? (
            <button type="button" className={w.key} data-tone="paper" data-size="md" onClick={reset}>
              Make another
            </button>
          ) : (
            <button type="button" className={w.key} disabled={!priced || busy || !live || !canCommit} aria-busy={busy || undefined} onClick={() => void submit()}>
              {busy ? 'Making the link…' : 'Create link'}
            </button>
          )
        }
      >
        {status === 'SUSPENDED' ? (
          <p className={shell.info} data-tone="warning">
            INRP2P has suspended your desk: no new deal link until INRP2P lifts it.
          </p>
        ) : !live ? (
          <p className={shell.info} data-tone="warning">
            <span>
              Take your desk live before you send deal links.{' '}
              <Link className={shell.textAction} href="/desk/settings">
                Go to Page
              </Link>
            </span>
          </p>
        ) : !canCommit ? (
          <p className={shell.info} data-tone="warning">
            A deal link commits your desk to a price. Someone who can accept quotes for your account makes them.
          </p>
        ) : null}

        {made && priced ? (
          <Send deskName={deskName} sells={sells} priced={priced} rate={rate} made={made} />
        ) : (
          <div className={t.form}>
            <Segmented<Direction>
              legend="The client"
              value={direction}
              onChange={pickDirection}
              options={[
                { value: 'SELL_USDT', label: 'Sells USDT', detail: prices.SELL_USDT?.rate ? `Your price ${rateText(prices.SELL_USDT.rate)}` : 'You buy' },
                { value: 'BUY_USDT', label: 'Buys USDT', detail: prices.BUY_USDT?.rate ? `Your price ${rateText(prices.BUY_USDT.rate)}` : 'You sell' },
              ]}
            />
            <div className={t.pair}>
              <Field
                label={fixedSide === 'BASE' ? 'Amount in USDT' : 'Amount in rupees'}
                placeholder={fixedSide === 'BASE' ? '1,000' : '1,00,000'}
                {...amountField(fixedSide === 'BASE' ? 'USDT' : 'INR', amount, setAmount)}
                adornment={fixedSide === 'BASE' ? null : '₹'}
                action={
                  <button type="button" className={shell.textAction} onClick={() => setFixedSide(fixedSide === 'BASE' ? 'QUOTE' : 'BASE')}>
                    {fixedSide === 'BASE' ? 'in ₹' : 'in USDT'}
                  </button>
                }
                data-autofocus=""
              />
              <Field label="Rate, ₹ per USDT" inputMode="decimal" autoComplete="off" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, ''))} adornment="₹" />
            </div>
            <Segmented legend="Link valid for" value={minutes} onChange={setMinutes} options={VALIDITY} />
            <Field label="Who it is for" hint="Only your desk sees this." maxLength={140} placeholder="Ravi, Telegram" value={note} onChange={(e) => setNote(e.target.value)} />

            {typeof deal === 'string' ? <p className={shell.error}>{deal}</p> : null}
            {priced ? <Terms sells={sells} priced={priced} feeBps={feeBps} /> : null}
            {error ? (
              <p className={shell.error} role="alert">
                {sentence(error)}
              </p>
            ) : null}
          </div>
        )}
      </Sheet>
      {dialog}
    </>
  );
}

/** The deal as it will settle: both sides of the client, then the desk's own USDT and what comes out of it. */
function Terms({ sells, priced, feeBps }: { sells: boolean; priced: Priced; feeBps?: number }) {
  const base = usdt(priced.base.toDecimalString());
  const rupees = inr(priced.clientInr.toDecimalString());
  const rows: readonly (readonly [string, string])[] = [
    [sells ? 'Client sends' : 'Client pays you', sells ? base : rupees],
    [sells ? 'You pay the client' : 'Client receives', sells ? rupees : base],
    ...(feeBps === undefined
      ? []
      : ([
          [sells ? (priced.networkFeeBase ? 'You receive at least' : 'You receive') : priced.networkFeeBase ? 'You put in escrow, at most' : 'You put in escrow', usdt(priced.routeBase!.toDecimalString())],
          [`INRP2P fee, ${percent(feeBps)}`, usdt(priced.platformFeeBase.toDecimalString())],
          ...(priced.networkFeeBase ? [['Network, in USDT', usdt(priced.networkFeeBase.toDecimalString())] as const] : []),
        ] as const)),
  ];
  return (
    <dl className={w.fields} aria-label="The deal">
      {rows.map(([label, value]) => (
        <div key={label} className={w.field}>
          <dt>{label}</dt>
          <dd className={w.num}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The link, made: said once on this screen, and handed to the chat the client is in. */
function Send({ deskName, sells, priced, rate, made }: { deskName: string; sells: boolean; priced: Priced; rate: string; made: { url: string; ref: string; expiresAt: string } }) {
  const { copied, copy } = useCopy(made.url);
  const base = usdt(priced.base.toDecimalString());
  const rupees = inr(priced.clientInr.toDecimalString());
  const words = `${deskName}: ${sells ? `you sell ${base} and receive ${rupees}` : `you buy ${base} for ${rupees}`} at ${rateText(rate)} per USDT. Open the link to accept:`;
  const share = async () => {
    if (typeof navigator.share === 'function') await navigator.share({ title: `Deal with ${deskName}`, text: `${words} ${made.url}` }).catch(() => {});
    else await navigator.clipboard.writeText(`${words} ${made.url}`).catch(() => {});
  };
  return (
    <div className={t.form}>
      <div className={t.made}>
        <Tick />
        <p>
          <b>{sells ? `${base} for ${rupees}` : `${base}, ${rupees}`}</b>
          Good until {clock(made.expiresAt)}, {dayMonth(made.expiresAt)}. The link is shown only now: send it, or copy it.
        </p>
      </div>
      <p className={t.link}>{made.url}</p>
      <div className={t.send}>
        <a className={w.key} data-tone="black" href={`https://wa.me/?text=${encodeURIComponent(`${words} ${made.url}`)}`} target="_blank" rel="noreferrer">
          Send in WhatsApp
        </a>
        <a className={w.key} data-tone="paper" data-size="md" href={`https://t.me/share/url?url=${encodeURIComponent(made.url)}&text=${encodeURIComponent(words)}`} target="_blank" rel="noreferrer">
          Telegram
        </a>
        <button type="button" className={w.key} data-tone="paper" data-size="md" onClick={() => void copy()}>
          <CopyIcon done={copied} size={21} />
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
        <button type="button" className={w.key} data-tone="paper" data-size="md" onClick={() => void share()}>
          More
        </button>
      </div>
    </div>
  );
}
