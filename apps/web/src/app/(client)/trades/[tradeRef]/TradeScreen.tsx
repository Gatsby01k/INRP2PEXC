'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Money, Rate } from '@inrp2p/kernel';
import type { PortalTrade } from '@inrp2p/portal';
import { CopyButton, DepositAddress, SettlementProgress, TransactionHash } from '@inrp2p/ui';
import { formatInr, formatIstDateTime, formatIstTime, formatRate, formatUsdtHeadline, maskUtr, shortenHash } from '@inrp2p/ui/format';
import { StateMark, useAssistantState } from '../../_assistant/AssistantPanel.tsx';
import { type Step, at, tradeAssistant } from '../../_assistant/model.ts';
import { CheckIcon, ClockIcon, DownloadIcon, ExternalIcon, PauseIcon, ReceiptIcon } from '../../_workspace/icons.tsx';
import { SuccessMark } from '../../_workspace/SuccessMark.tsx';
import { DealRail } from '../../_workspace/DealRail.tsx';
import { Amount } from '../../../../components/Amount.tsx';
import { type Figure, Figures, Track } from '../../_workspace/OrderSummary.tsx';
import { P2pDealCard, P2pDealChat } from './P2pDeal.tsx';
import { DealStage } from './DealStage.tsx';
import { DEAL_GOES_ON, dealArrival, dealNote } from './dealPlay.ts';
import { DayGame, GameBoundary } from '../../_play/PlayStrip.tsx';
import shell from '../../shell.module.css';
import styles from './trade.module.css';

type LegStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

const LEG_STATUS: Record<string, LegStatus> = {
  DRAFT: 'PENDING',
  PENDING: 'PENDING',
  SENT: 'PROCESSING',
  PROCESSING: 'PROCESSING',
  EVIDENCE_RECORDED: 'PROCESSING',
  CONFIRMED: 'COMPLETED',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
};

const LEG_WORDS: Record<LegStatus, string> = { PENDING: 'Scheduled', PROCESSING: 'On its way', COMPLETED: 'Received', FAILED: 'Failed', CANCELLED: 'Cancelled' };

const STAGE_LABELS = {
  SELL_USDT: ['Quote accepted', 'USDT received', 'INR paid out', 'Settled'],
  BUY_USDT: ['Quote accepted', 'INR received', 'USDT sent', 'Settled'],
} as const;

/** P2P (ADR 0019): the same four stages, in the words of a deal where the rupees go straight to the other side. */
const P2P_STAGE_LABELS = {
  SELL_USDT: ['Quote accepted', 'USDT in escrow', 'INR from the buyer', 'Settled'],
  BUY_USDT: ['Quote accepted', 'INR to the seller', 'USDT released', 'Settled'],
} as const;

/** A public explorer for a TRON transaction, where the client can check it themselves. */
const explorer = (hash: string) => `https://tronscan.org/#/transaction/${hash}`;

/** The portal's four stages, labelled for the direction; a cancelled trade stops at the stage it was waiting on. */
function stepsOf(view: PortalTrade): (Step & { at: string | null })[] {
  const cancelled = view.trade.status === 'CANCELLED';
  // A P2P SELL whose buyer did not pay unwinds (ADR 0020 §2.15): the step it stopped at says so; a disputed one waits on INRP2P.
  const refund = view.p2p?.step === 'REFUND';
  const disputed = view.p2p?.dispute?.status === 'OPEN';
  return view.stages.map((s, i) => {
    const label = (view.p2p ? P2P_STAGE_LABELS : STAGE_LABELS)[view.trade.direction][i] ?? s.key;
    if ((cancelled || refund) && s.status === 'current') return { label, status: 'exception' as const, detail: refund ? 'not paid — USDT going back' : 'cancelled', at: s.at };
    if (disputed && s.status === 'current') return { label, status: s.status, detail: 'INRP2P is checking', at: s.at };
    return { label, status: s.status, ...(s.detail ? { detail: s.detail } : {}), at: s.at };
  });
}

interface Event {
  readonly at: string;
  readonly title: string;
  readonly detail?: string;
  readonly tone: 'done' | 'progress' | 'neutral';
  readonly href?: string;
}

/** What has happened on the trade, newest first: every step of record, each payment with its reference. */
function eventsOf(view: PortalTrade, sell: boolean, rate: string): Event[] {
  const { trade, settlement } = view;
  const events: Event[] = [{ at: trade.openedAt, title: 'Trade opened', detail: `Quote accepted at ${rate} per USDT`, tone: 'done' }];
  if (view.incoming) {
    events.push({
      at: view.incoming.detectedAt,
      title: view.incoming.state === 'CONFIRMED' ? 'Your USDT arrived and is final' : 'Your USDT was seen on-chain',
      detail: `${formatUsdtHeadline(Money.parse(view.incoming.amount, 'USDT'))} · tx ${shortenHash(view.incoming.txHash)}`,
      tone: view.incoming.state === 'CONFIRMED' ? 'done' : 'progress',
      href: explorer(view.incoming.txHash),
    });
  }
  const funded = view.stages[1];
  if (!sell && funded?.status === 'done' && funded.at) events.push({ at: funded.at, title: 'Your INR was confirmed', tone: 'done' });
  for (const p of settlement.payments) {
    if (!p.confirmedAt) continue;
    const amount = settlement.expected.currency === 'INR' ? formatInr(Money.parse(p.amount, 'INR')) : formatUsdtHeadline(Money.parse(p.amount, 'USDT'));
    events.push({
      at: p.confirmedAt,
      title: sell ? `${amount} paid to ${view.destination}` : `${amount} sent to your wallet`,
      ...(p.reference ? { detail: sell ? `UTR ${maskUtr(p.reference)}` : `tx ${shortenHash(p.reference)}` } : {}),
      tone: 'done',
      ...(!sell && p.reference ? { href: explorer(p.reference) } : {}),
    });
  }
  if (view.completedAt) events.push({ at: view.completedAt, title: 'Settled in full', tone: 'done' });
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** The headline of a P2P deal (ADR 0019): what the deal waits on, said the way the client lives it. */
function p2pHeadline(deal: NonNullable<PortalTrade['p2p']>, sell: boolean, usdt: string, inr: string): { title: string; body: string } | null {
  // A dispute (block 9): the seller said the rupees did not arrive, and INRP2P decides from the seller's bank.
  if (deal.dispute?.status === 'OPEN') {
    return sell
      ? { title: 'INRP2P is checking the payment', body: `You said ${inr} has not arrived. Your USDT stays locked in escrow until INRP2P decides — from your bank’s evidence, not the buyer’s word.` }
      : { title: 'The seller says your payment has not arrived', body: `INRP2P is checking it with the seller’s bank. Your ${usdt} stays locked in escrow meanwhile — add your bank’s details below.` };
  }
  if (deal.step === 'REFUND') {
    return {
      title: `Your ${usdt} is going back to you`,
      body: `${deal.unwind?.reason === 'NOT_PAID' ? 'INRP2P found the buyer’s payment did not arrive' : 'The buyer did not pay in time'}, so the trade is cancelled once your USDT is back. Nothing of yours is kept.`,
    };
  }
  if (sell) {
    if (deal.step === 'ESCROW') return { title: `Send your ${usdt} to the escrow`, body: `Once it is locked there, the buyer pays you ${inr} straight to your account. Nothing leaves the escrow until you confirm the rupees arrived.` };
    if (deal.step === 'PAY') return { title: `The buyer is paying you ${inr}`, body: 'Your USDT is locked in INRP2P’s escrow. It is released only when you confirm the money is in your account.' };
    if (deal.step === 'CONFIRM') return { title: `Check your bank for ${inr}`, body: 'The buyer says they paid. Confirm it once you see the credit — that releases the escrow.' };
    if (deal.step === 'RELEASE') return { title: 'Done on your side', body: 'You confirmed the INR; INRP2P is releasing the escrow to the buyer.' };
    return null;
  }
  if (deal.step === 'ESCROW') return { title: `Securing your ${usdt}`, body: 'The seller is putting the USDT in INRP2P’s escrow first. You pay only once it is locked for you.' };
  if (deal.step === 'PAY') return { title: `Your ${usdt} is locked in escrow`, body: `Now pay the seller ${inr} straight from your own account and tell us the reference. The escrow releases the USDT to you as soon as the seller confirms it.` };
  if (deal.step === 'CONFIRM') return { title: 'The seller is confirming your payment', body: `As soon as they see your ${inr}, the escrow releases your ${usdt}.` };
  if (deal.step === 'RELEASE') return { title: `Your ${usdt} is on its way`, body: 'Payment confirmed. INRP2P is sending the USDT from escrow to your wallet.' };
  return null;
}

/** How often the screen looks again while money is still moving, or a settled trade's receipt is still to come. */
const LIVE_POLL_MS = 10_000;

/**
 * The trade screen answers one question — where is my money — the way the best money-tracking screens do: the state
 * in a sentence, as the page's headline; the journey as one track the money moves along; the one thing the client
 * has to do, if anything, as the page's only call to action; the payments as they land; and underneath, everything
 * that has happened, with times and references. The terms sit beside it for reference.
 *
 * Everything here came from the domain's client projections. There is no figure on this page the desk has not
 * already committed to, and nothing about how the desk sourced the other side of the trade (SECURITY §5).
 */
export function TradeScreen({ view, justOpened = false, initial }: { view: PortalTrade; justOpened?: boolean; initial?: string }) {
  const router = useRouter();
  // Arriving straight from accepting the quote: said once, with the mark closing — and not again on a reload.
  const [welcome, setWelcome] = useState(justOpened);
  useEffect(() => {
    if (!justOpened) return;
    window.history.replaceState(null, '', window.location.pathname);
    const t = window.setTimeout(() => setWelcome(false), 9000);
    return () => window.clearTimeout(t);
  }, [justOpened]);
  const { trade, settlement } = view;
  const moving = trade.status !== 'COMPLETED' && trade.status !== 'CANCELLED';
  const receiptDue = trade.status === 'COMPLETED' && !view.receipt;
  const status = tradeAssistant(view);
  useAssistantState(status);

  // The trade's state changes on the desk's side and the chain's, not the client's: while it can still change,
  // the page looks again every few seconds (only while it is being looked at), so a transfer arriving, a payment
  // going out or the trade settling is seen as it happens.
  useEffect(() => {
    if (!moving && !receiptDue) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, LIVE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [moving, receiptDue, router]);

  // ADR 0048: SuperCricket, played while the deal waits on the other side. Held here, over the page, so it is still on the
  // screen when the deal comes to the viewer and can stop for it itself; `known` is what there was when it was opened.
  const [playing, setPlaying] = useState<{ readonly known: string | null } | null>(null);
  const came = playing ? dealArrival(view) : null;
  const arrival = came && came.key !== playing?.known ? came : null;

  const steps = stepsOf(view);
  const sell = trade.direction === 'SELL_USDT';
  const usdt = formatUsdtHeadline(Money.parse(trade.base.amount, 'USDT'));
  const inr = formatInr(Money.parse(trade.inr.amount, 'INR'));
  const rate = formatRate(Rate.parse(trade.clientRate, 'CLIENT'));
  const inrExact = formatInr(Money.parse(trade.inr.amount, 'INR'), { fraction: 'always' });
  const inrSettlement = settlement.expected.currency === 'INR';
  const receipt = `/api/receipts/${encodeURIComponent(trade.ref)}`;
  const p2p = view.p2p;
  // P2P (ADR 0019): a buyer's move begins only once the seller's USDT is in escrow.
  const yourMove = trade.status === 'AWAITING_FIRST_LEG' && !view.onHold && !(p2p && !sell && p2p.step === 'ESCROW');
  const events = eventsOf(view, sell, rate);
  const exactAmount = trade.depositInstructions ? Money.parse(trade.depositInstructions.amount, 'USDT').toDecimalString() : null;
  // While the trade waits on the client, the headline says what it is waiting for; the card below says how.
  const p2pHead = p2p && (!view.onHold || p2p.dispute?.status === 'OPEN') ? p2pHeadline(p2p, sell, usdt, inr) : null;
  const headline = p2pHead
    ? p2pHead
    : yourMove
    ? {
        title: sell ? `Waiting for your ${usdt}` : `Waiting for your ${inr}`,
        body: sell
          ? 'Send it to this trade’s own address below. Your INR follows as soon as it is final on-chain.'
          : 'Pay it from your own account, as shown below, then tell us the reference. Your USDT follows as soon as the payment is confirmed.',
      }
    : { title: status.title, body: status.body };

  // What each stop of the journey says under its name: when it was reached, or what it is waiting for.
  const trackNote: NonNullable<Parameters<typeof Track>[0]['note']> = (s) =>
              s.status === 'done' && 'at' in s && s.at
                ? formatIstTime(new Date(s.at as string))
                : s.status === 'current'
                  ? view.onHold && p2p?.dispute?.status !== 'OPEN'
                    ? 'on hold'
                    : (s.detail ?? 'in progress')
                  : s.status === 'exception'
                    ? (s.detail ?? 'cancelled')
                    : '';

  // Where the deal is, as its journey counts it: the stop being waited on, of the four, and what it is.
  const stopAt = steps.findIndex((s) => s.status === 'current' || s.status === 'exception');
  const figures: Figure[] = [
    { label: sell ? 'You sell' : 'You pay', value: <Amount value={sell ? usdt : inrExact} /> },
    { label: 'You receive', value: <Amount value={sell ? inrExact : usdt} /> },
    { label: 'Rate', value: <Amount value={rate} /> },
    ...(trade.networkFee ? [{ label: 'Network fee', value: <Amount value={formatUsdtHeadline(Money.parse(trade.networkFee.amount, 'USDT'))} /> }] : []),
    // A P2P deal's stops run along its stage; the figures are the terms alone.
    ...(stopAt >= 0 && !p2p
      ? [
          {
            label: 'Step',
            value: (
              <>
                {stopAt + 1}
                <span className={styles.stepOf} data-wrap={trade.networkFee ? '' : undefined}>
                  of {steps.length} · {steps[stopAt]!.label}
                </span>
              </>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <main className={shell.main} {...(p2p ? { 'data-deal-rail': '' } : {})}>
        {welcome ? (
          <section className={styles.opened} role="status">
            <SuccessMark size={40} />
            <span className={styles.openedText}>
              <strong>{trade.ref} is open</strong>
              <span>
                {rate}/USDT, fixed for the whole {sell ? usdt : inr}.
              </span>
            </span>
            <button type="button" className={styles.openedClose} onClick={() => setWelcome(false)} aria-label="Dismiss">
              ×
            </button>
          </section>
        ) : null}
        {p2p ? (
          <>
            <DealStage view={view} onPlay={() => setPlaying({ known: dealArrival(view)?.key ?? null })} />
            <P2pDealCard view={view} staged />
            {/* Where the money is, and the terms: the deal's map under its move. */}
            <section className={`${shell.card} ${styles.hero} ${styles.map}`} aria-label="Where the money is">
              <div className={styles.rail}>
                <DealRail
                  viewer={sell ? 'seller' : 'buyer'}
                  step={p2p.step}
                  usdt={usdt}
                  inr={inrExact}
                  label={headline.title}
                  {...(initial ? { initial } : {})}
                  sent={sell && view.incoming?.state === 'CONFIRMED' ? `SENT ${formatIstTime(new Date(view.incoming.detectedAt)).replace(' IST', '')} · FINAL` : null}
                  rail={p2p.payments.findLast((x) => x.rail)?.rail ?? null}
                  inrTo={sell ? `to ${view.destination.replace(/ Bank\b/, '')}` : null}
                />
              </div>
              <Figures figures={figures} />
            </section>
          </>
        ) : (
        <section className={`${shell.card} ${styles.hero}`} data-mood={status.mood} aria-labelledby="state-title">
          {view.onHold ? (
            <p className={styles.hold} role="status">
              <PauseIcon />
              Paused while the desk checks something. Nothing is lost.
            </p>
          ) : null}
          <div className={styles.state} aria-live="polite">
            <StateMark mood={status.mood} />
            <div className={styles.stateText}>
              <h2 id="state-title" className={styles.stateTitle}>
                {headline.title}
              </h2>
              <p className={styles.stateBody}>{headline.body}</p>
            </div>
          </div>

          <Track steps={steps} label="Trade progress" note={trackNote} />
          <Figures figures={figures} />
        </section>
        )}

        {sell && !p2p && trade.depositInstructions && view.incoming === null && trade.status !== 'CANCELLED' ? (
          <section className={`${shell.card} ${styles.action}`} aria-labelledby="deposit-title" data-attention={yourMove || undefined}>
            <div className={`${styles.actionHead} ${shell.cap}`}>
              <div className={styles.actionHeadText}>
                <span className={styles.actionBadge}>Your move</span>
                <h2 id="deposit-title" className={styles.actionTitle}>
                  Send your USDT
                </h2>
              </div>
            </div>
            <p className={styles.actionText}>
              Scan the code or copy the address into your wallet. The transfer is picked up on-chain the moment it lands — there is nothing to tell the desk.
            </p>
            <DepositAddress
              address={trade.depositInstructions.address}
              amount={Money.parse(trade.depositInstructions.amount, 'USDT')}
              network="TRC20"
              tradeRef={trade.ref}
              framed={false}
            />
            {exactAmount ? (
              <div className={styles.copyRow}>
                <span className={shell.muted}>Exact amount for your wallet</span>
                <span className={styles.copyValue}>
                  <span className="ix-num">{exactAmount} USDT</span>
                  <CopyButton value={exactAmount} label="exact USDT amount" />
                </span>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* A P2P deal's payments are on its own card; this list is for the desk's own settlements. */}
        {settlement.payments.length > 0 && !p2p ? (
          <section className={shell.card} aria-label={inrSettlement ? 'INR settlement' : 'USDT delivery'}>
            <div className={shell.cardHead}>
              <h2 className={shell.cardTitle}>{inrSettlement ? 'Your INR' : 'Your USDT'}</h2>
              <span className={shell.muted}>
                {/* The figures are on the bar below for INR; the head says only how the payments stand. */}
                {settlement.remaining.amount.replace(/[0.]/g, '') === ''
                  ? 'Paid in full'
                  : inrSettlement
                    ? `${settlement.payments.length} payment${settlement.payments.length === 1 ? '' : 's'} so far`
                    : `${formatUsdtHeadline(Money.parse(settlement.remaining.amount, 'USDT'))} still to come`}
              </span>
            </div>
            {inrSettlement ? <SettlementProgress received={Money.parse(settlement.paid.amount, 'INR')} total={Money.parse(settlement.expected.amount, 'INR')} /> : null}
            <ul className={styles.payments}>
              {settlement.payments.map((p) => {
                const state = LEG_STATUS[p.status] ?? 'PENDING';
                return (
                  <li key={p.ref} className={styles.payment} data-state={state.toLowerCase()}>
                    <span className={styles.paymentMark} aria-hidden="true">
                      {state === 'COMPLETED' ? <CheckIcon /> : <ClockIcon />}
                    </span>
                    <span className={styles.paymentAmount}>
                      {inrSettlement ? formatInr(Money.parse(p.amount, 'INR')) : formatUsdtHeadline(Money.parse(p.amount, 'USDT'))}
                    </span>
                    <span className={styles.paymentMeta}>
                      {LEG_WORDS[state]}
                      {p.reference ? ` · ${inrSettlement ? `UTR ${maskUtr(p.reference)}` : `tx ${shortenHash(p.reference)}`}` : ''}
                    </span>
                    <span className={styles.paymentTime}>{p.confirmedAt ? formatIstDateTime(new Date(p.confirmedAt)).split(', ')[1] : ''}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </main>

      <aside className={`${shell.aside} ${styles.side}`} aria-label="Chat and details">
        {p2p ? <P2pDealChat view={view} /> : null}

        {/* The details are words on the paper, not another card: the page's cards are its work. */}
        {(p2p && sell) && !view.incoming && !view.receipt && trade.status !== 'COMPLETED' ? null : (
        <section className={styles.paper} aria-labelledby="summary-title">
          <h2 id="summary-title" className={styles.paperTitle}>
            Details
          </h2>
          <dl className={shell.facts}>
            {p2p && sell ? null : (
              <div>
                <dt>{sell ? 'INR to' : 'USDT to'}</dt>
                <dd>{view.destination}</dd>
              </div>
            )}
            {view.incoming ? (
              <div>
                <dt>Your transfer</dt>
                <dd>
                  {p2p ? (
                    // A P2P deal's rail already says the transfer is final: here it is only the hash, to check it.
                    <a className={styles.hashLink} href={explorer(view.incoming.txHash)} target="_blank" rel="noreferrer noopener" title="Open on Tronscan">
                      <span>{shortenHash(view.incoming.txHash)}</span>
                      <ExternalIcon />
                      <small className={styles.hashState}>{view.incoming.state === 'CONFIRMED' ? 'Confirmed' : 'Seen, not final'}</small>
                    </a>
                  ) : (
                    <TransactionHash hash={view.incoming.txHash} explorerUrl={explorer(view.incoming.txHash)} finality={view.incoming.state === 'CONFIRMED' ? 'Confirmed' : 'Seen, not final'} copy={false} />
                  )}
                </dd>
              </div>
            ) : null}
            {!view.receipt && trade.status === 'COMPLETED' ? (
              <div>
                <dt>Receipt</dt>
                <dd className={styles.quietValue}>Being issued</dd>
              </div>
            ) : null}
          </dl>
          {view.receipt ? (
            <div className={styles.receipt}>
              <ReceiptIcon className={styles.receiptIcon} />
              <span className={styles.receiptText}>Settlement receipt</span>
              <a className={shell.secondaryAction} data-size="sm" href={receipt} target="_blank" rel="noreferrer">
                View
              </a>
              <a className={shell.secondaryAction} data-size="sm" href={`${receipt}?format=pdf`} download>
                <DownloadIcon />
                PDF
              </a>
            </div>
          ) : null}
        </section>
        )}

        {/* What happened, and when: there when asked for, folded away while the deal is the page's work. */}
        <details className={`${styles.paper} ${styles.fold}`}>
          <summary className={styles.foldHead}>
            <h2 id="activity-title" className={styles.paperTitle}>
              Activity
            </h2>
            <span className={styles.foldMeta}>
              {events.length} · {at(trade.openedAt)}
            </span>
          </summary>
          <ol className={styles.timeline}>
            {events.map((e, i) => (
              <li key={`${e.at}-${i}`} className={styles.event} data-tone={e.tone}>
                <span className={styles.eventDot} aria-hidden="true" />
                <span className={styles.eventText}>
                  <span className={styles.eventTitle}>{e.title}</span>
                  {e.detail ? (
                    e.href ? (
                      <a className={styles.eventDetail} href={e.href} target="_blank" rel="noreferrer noopener">
                        {e.detail} ↗
                      </a>
                    ) : (
                      <span className={styles.eventDetail}>{e.detail}</span>
                    )
                  ) : null}
                </span>
                <time className={styles.eventTime} dateTime={e.at}>
                  {formatIstDateTime(new Date(e.at)).replace(' IST', '')}
                </time>
              </li>
            ))}
          </ol>
        </details>
      </aside>

      {playing && p2p ? (
        <GameBoundary onError={() => setPlaying(null)}>
          <Suspense fallback={null}>
            <DayGame
              search={dealNote(view).chip}
              promise={dealNote(view).promise}
              arrival={arrival}
              gone={DEAL_GOES_ON}
              serverNow={Date.parse(p2p.now)}
              onMove={() => {
                setPlaying(null);
                // To the deal's stage, at the top of the page, where its one move is.
                window.scrollTo({ top: 0 });
              }}
              onClose={() => setPlaying(null)}
            />
          </Suspense>
        </GameBoundary>
      ) : null}
    </>
  );
}
