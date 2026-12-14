'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Rate, isAwakeIst } from '@inrp2p/kernel';
import type { ExchangeView } from '@inrp2p/portal';
import { ArcLoader } from '@inrp2p/ui';
import { formatIstDateTime, formatIstTime, formatRate } from '@inrp2p/ui/format';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { requestQuoteAction, withdrawRequestAction } from '../../../server/actions/client.ts';
import { declinePeerAction, leaveSeatAction, meetMiddleAction, meetPeerAction, setWaitAction, startPeerAction, stillLookingAction, takeSeatAction } from '../../../server/actions/peer.ts';
import { startTelegramLinkAction } from '../../../server/actions/telegram.ts';
import { RobotFigure } from '../_assistant/RobotFigure.tsx';
import { PlayStrip } from '../_play/PlayStrip.tsx';
import { RobotSays } from '../_robot/RobotSays.tsx';
import { sessionWords, waitingSpeech } from '../_robot/speech.ts';
import { ArrowIcon, BellIcon, BoltIcon, CheckIcon, MeetIcon, PeerIcon, PlaneIcon, RateIcon, UserIcon, UsersIcon } from '../_workspace/icons.tsx';
import { Amount } from '../../../components/Amount.tsx';
import { StateRing } from '../_workspace/StateRing.tsx';
import { Countdown } from './QuoteCard.tsx';
import { GapRail } from './GapRail.tsx';
import { useMarket } from '../_workspace/useMarket.ts';
import { legAmount } from './amounts.ts';
import { RequestSheet } from './RequestSheet.tsx';
import shell from '../shell.module.css';
import styles from './exchange.module.css';
import stage from './stage.module.css';
import { usePush } from './usePush.ts';
import { searchingChip, waitingLead } from './waiting.ts';

/** How the client hears that its price is ready: its Telegram, when linked, its email, when it has a real one, and this browser. */
export interface WaitingAlerts {
  /** `bot`: the deployment has a Telegram bot, so a chat can be linked from here. */
  readonly telegram: { readonly on: boolean; readonly username: string | null; readonly bot?: boolean };
  readonly email: string | null;
  /** ADR 0033 §2.6: the deployment's Web Push key, when it has one — the browser can then be told too. */
  readonly pushKey?: string | null;
}

const ordinal = (n: number): string => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
const rateOf = (decimal: string): string => formatRate(Rate.parse(decimal, 'CLIENT'));

/** ADR 0033: how long to keep looking, as the client chooses it. */
const LOOK_FOR = [
  { hours: 1, label: '1 h' },
  { hours: 24, label: '1 day' },
  { hours: 72, label: '3 days' },
  { hours: 168, label: '1 week' },
] as const;

/**
 * ADR 0032: a request nothing priced is not turned away — this is the wait, as the twin of the firm quote's stage, so the
 * page keeps its shape when the price arrives: the request on its sheet; beside it, on the mark's orange, the robot
 * searching inside its halo, and only what the client needs to know.
 *
 * ADR 0033: the wait is also a place in the book. One thing leads the stage at a time — another client's yes waiting for
 * this one's start; this client's own yes waiting for the other's; a pause after this client missed a meeting; another
 * client ready at a price that works ("Buy at ₹102.26"); or the search itself, with another client's price close by as one
 * quiet line. Every figure is one of record; a price from the market is said as an estimate.
 *
 * ADR 0047: a meeting gives its maker one hour, and email does not reach anybody in an hour. So a request that can only
 * be told by email asks one thing before anything else — where Bhai calls: this device, or Telegram. It is asked as the
 * stage's own question with its two answers, not as a link under the search; the search goes on behind it meanwhile.
 *
 * A wait with nothing to act on is also the one moment a person has time to spare on this page: the stage then offers a
 * game with Bhai (`onPlay`, `_play/PlayStrip`). Never beside a decision — a price to take, a deal to start, a question.
 *
 * ADR 0054: when the book has nothing to act on now, the wait leads with Bhai ka Bazaar — the next session, who is in on
 * the other side, the bound a seat keeps to, and one move: "Take my seat". Seated, the stage says so and when; Bhai asks
 * where to call only then, since the deal starts by itself.
 */
export function WaitingCard({ view, alerts, now, onPlay }: { view: ExchangeView; alerts: WaitingAlerts; now: number; onPlay?: (() => void) | undefined }) {
  const router = useRouter();
  const { run, busy, error, dialog } = useCommand();
  const [stopping, setStopping] = useState(false);
  const market = useMarket();
  const push = usePush(alerts.pushKey ?? null);
  // The link that hands this account to the bot, once asked for: the second tap opens Telegram.
  const [telegramUrl, setTelegramUrl] = useState<string | null>(null);
  const request = view.request!;
  const wait = request.waiting;
  const sell = request.direction === 'SELL_USDT';
  const other = sell ? 'buyer' : 'seller';
  const onMarket = wait?.on === 'MARKET';
  const since = Date.parse(wait?.since ?? request.createdAt);
  const until = new Date(wait?.until ?? request.waitingUntil!);
  const day = (d: Date) => formatIstDateTime(d).split(',')[0];
  const lookingUntil =
    day(until) === day(new Date(now)) ? `today, ${formatIstTime(until)}` : day(until) === day(new Date(now + 86_400_000)) ? `tomorrow, ${formatIstTime(until)}` : formatIstDateTime(until);

  // The book: a meeting this request is in leads; then a pause; then another client's price (`waitingLead`).
  const { meeting, paused, ready, near, middle, actionable, readyNow } = waitingLead(request);

  // The other side of the deal, about, at the market's rate for this direction — the same reference the firm price is bounded by.
  const rate = market ? Number((sell ? market.SELL_USDT : market.BUY_USDT) ?? NaN) : NaN;
  const amount = Number(request.amount);
  const known = Number.isFinite(rate) && rate > 0 && Number.isFinite(amount);
  const estimate = !known ? null : request.currency === 'USDT' ? { figure: `₹${legAmount(String(Math.round(amount * rate)), 'INR')}`, unit: null } : { figure: legAmount((amount / rate).toFixed(2), 'USDT'), unit: 'USDT' };
  const marketRate = known ? formatRate(Rate.parse(rate.toFixed(6), 'CLIENT')) : null;
  const expectLabel = request.currency === 'USDT' ? (sell ? 'At today’s market you get about' : 'At today’s market you pay about') : sell ? 'At today’s market you sell about' : 'At today’s market you get about';

  // What a meeting gives this client: rupees for its USDT when it sells, USDT for its rupees when it buys.
  const deal = meeting ? { base: meeting.base, inr: meeting.inr, network: meeting.network, rate: meeting.rate } : ready?.deal ? { ...ready.deal, rate: ready.rate } : null;
  // USDT to the cent, never rounded up: what a person reads; the deal page carries every decimal.
  const cents = (usdt: string): string => legAmount(usdt.replace(/^(\d+\.\d{2})\d+$/, '$1'), 'USDT');

  // `readyNow`: what a trader holds ready now — less than asked, so asking for it is priced at once.
  const destination = sell ? view.destinations.banks.find((b) => request.destination.includes(b.last4))?.id : view.destinations.wallets.find((w) => request.destination.includes(w.address.slice(-4)))?.id;

  const after = (ok: boolean) => robotCues.emit(ok ? { kind: 'submitted' } : { kind: 'problem' });
  const stop = async (then?: () => void) => {
    const out = await run('Stop looking', (key) => withdrawRequestAction({ requestRef: request.ref }, key));
    if (!out.ok) {
      robotCues.emit({ kind: 'problem' });
      return;
    }
    setStopping(false);
    then?.();
  };
  // Another amount is a new request: this one is withdrawn, and the form comes back on the same side.
  const changeAmount = () => void stop(() => router.push(`/exchange?direction=${sell ? 'sell' : 'buy'}`));
  // Asking for what is ready replaces this request (one live request per client) and is priced at once.
  const takeReady = async () => {
    if (!readyNow || !destination) return;
    robotCues.emit({ kind: 'wait', on: true });
    const out = await run(`${sell ? 'Sell' : 'Buy'} ${legAmount(readyNow, 'USDT')} USDT now`, (key) =>
      requestQuoteAction({ direction: request.direction, fixedSide: 'BASE', amount: readyNow, targetRate: null, ...(sell ? { bankAccountId: destination } : { walletId: destination }) }, key),
    );
    robotCues.emit({ kind: 'wait', on: false });
    after(out.ok);
  };
  const meet = async (at: string) => after((await run(`${sell ? 'Sell' : 'Buy'} at ${rateOf(at)}`, (key) => meetPeerAction({ requestRef: request.ref, rate: at }, key))).ok);
  const meetHalfway = async (at: string) => after((await run(`Meet in the middle at ${rateOf(at)}`, (key) => meetMiddleAction({ requestRef: request.ref, rate: at }, key))).ok);
  const start = async () => {
    if (!meeting) return;
    const out = await run('Start the deal', (key) => startPeerAction({ matchRef: meeting.ref }, key));
    // Started: the robot locks in, as on an accepted quote; then the deal's own page.
    robotCues.emit(out.ok ? { kind: 'lock' } : { kind: 'problem' });
    if (out.ok && meeting.orderRef) router.push(`/deals/${encodeURIComponent(meeting.orderRef)}`);
  };
  const decline = async () => meeting && after((await run('Not this one', (key) => declinePeerAction({ matchRef: meeting.ref }, key))).ok);
  const resume = async () => after((await run('Still looking', (key) => stillLookingAction({ requestRef: request.ref }, key))).ok);

  // ADR 0054: Bazaar — a seat to take when nothing else is there to act on, or the seat already taken.
  const bazaar = request.bazaar?.on ? request.bazaar : null;
  const quiet = !meeting && !paused && !ready && !near && !onMarket;
  const seatOffer = quiet && !readyNow && bazaar?.offer ? bazaar.offer : null;
  const seat = quiet && bazaar?.seat ? bazaar.seat : null;
  const session = bazaar ? (bazaar.openNow ? 'now' : sessionWords(bazaar.at, now)) : '';
  const takeMySeat = async () => {
    if (!seatOffer) return;
    const out = await run('Take my seat', (key) => takeSeatAction({ requestRef: request.ref, bound: seatOffer.own ? null : seatOffer.bound }, key));
    robotCues.emit(out.ok ? { kind: 'lock' } : { kind: 'problem' });
  };
  const leaveMySeat = async () => after((await run('Leave my seat', (key) => leaveSeatAction({ requestRef: request.ref }, key))).ok);
  const lookFor = async (hours: number) => after((await run('Look for longer', (key) => setWaitAction({ requestRef: request.ref, hours }, key))).ok);

  const online = wait?.tradersOnline ?? 0;
  const Other = sell ? 'Buyer' : 'Seller';
  const pushable = push.state === 'off' || push.state === 'asking';

  // ADR 0047: somewhere Bhai can call. Asked once this browser is known, and only while nothing else leads the stage.
  const reachable = alerts.telegram.on || push.state === 'on';
  const canTelegram = alerts.telegram.bot !== false;
  const askReach = push.ready && !reachable && (pushable || canTelegram) && !meeting && !ready && !paused && !near && !readyNow && !onMarket && !seatOffer;
  const connectTelegram = async () => {
    const out = await run('Call me on Telegram', (key) => startTelegramLinkAction(key));
    if (out.ok) setTelegramUrl(out.result.url);
  };
  // While the person is pressing Start in Telegram, the page looks again by itself and the question goes away.
  const linking = telegramUrl !== null && !alerts.telegram.on;
  useEffect(() => {
    if (!linking) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 3_000);
    return () => window.clearInterval(t);
  }, [linking, router]);

  // ADR 0047: the maker's hour runs while India is awake; in the night it stands still, and the stage says so.
  const night = meeting ? !isAwakeIst(now) : false;

  // A gap, said as the one figure that matters: how far the other client's price is from this client's own.
  const own = request.targetRate ? Rate.parse(request.targetRate, 'CLIENT').micro : null;
  const gap = near && own !== null ? (() => {
    const at = Rate.parse(near.rate, 'CLIENT').micro;
    return formatRate(Rate.ofMicro(at > own ? at - own : own - at, 'CLIENT'));
  })() : null;

  // One title per state; a sentence only where a figure cannot say it.
  const title = meeting
    ? meeting.role === 'MAKER' ? (meeting.halfway ? `A ${other} meets you in the middle` : `A ${other} took your price`) : `Waiting for the ${other}`
    : paused ? `You missed a ${other}`
      : ready ? `A ${other} is ready`
        : middle ? `Meet the ${other} in the middle`
          : near && gap ? `A ${other} is ${gap} away`
          : onMarket ? 'Prices are paused for a moment'
            : seatOffer ? (bazaar!.openNow ? 'Bazaar is on now' : `Bazaar at ${session}`)
              : askReach ? 'Where do I call you?'
                : seat ? (bazaar!.openNow ? 'Bazaar is on — you’re in' : `You’re in · ${session}`) : 'Finding you a price';
  const body = onMarket && !meeting ? 'Your request is priced the moment the market rate is back.'
    : askReach && seat ? `You’re in for ${session}. When I find your ${other} the deal starts by itself, and email is too slow for that.`
      : askReach ? `I’m looking already. When a ${other} comes you have one hour to say yes, and email is too slow for that.` : null;

  const chip = meeting
    ? meeting.role === 'MAKER' ? 'Another client · waiting for you' : meeting.halfway ? `${Other} · asked to meet half way` : `${Other} · asked to start`
    : ready ? 'Another client · ready now'
      : paused ? 'Paused for other clients'
        : seat ? 'Bazaar · seat taken'
          : seatOffer ? 'Bazaar · seats open'
            : searchingChip(request, now);

  // The robot answers what happens in the book: it reads another client's price the moment one is there to act on, and
  // rests in the state of record (focused on a price to act on, waiting on the other client, concerned when paused).
  const mood = meeting?.role === 'MAKER' || ready ? 'focused' : paused ? 'alert' : 'waiting';
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (actionable && actionable !== seen.current) robotCues.emit({ kind: 'rate' });
    seen.current = actionable;
  }, [actionable]);

  // Time to spare: nothing on the stage asks for a decision, so the game may be offered.
  const canPlay = onPlay !== undefined && !askReach && !paused && !ready && !near && !readyNow && !seatOffer && meeting?.role !== 'MAKER';

  // The wait's own length, chosen on the sheet: a length already behind it cannot be chosen.
  const waitedMs = now - since;
  const hours = wait?.waitHours ?? 24;

  // What the request is expected to bring. While Bhai asks where to call, it stands under the answer: the question first.
  const expect = !paused && estimate ? (
    <div className={stage.expect}>
      <span className={stage.getLabel}>{expectLabel}</span>
      <span className={stage.expectFigure}>
        {estimate.figure}
        {estimate.unit ? <span className={stage.getUnit}>{estimate.unit}</span> : null}
      </span>
      <span className={stage.getSub}>{marketRate} per USDT · fixed when someone takes it</span>
    </div>
  ) : null;

  return (
    <>
      <section className={stage.deal} data-even="" data-waiting="" aria-label="Request waiting for a price" data-robot-target="panel">
        <RequestSheet
          direction={request.direction}
          amount={legAmount(request.amount, request.currency)}
          currency={request.currency}
          destination={request.destination}
          destinations={view.destinations}
          targetRate={request.targetRate ? formatRate(Rate.parse(request.targetRate, 'CLIENT')) : null}
          sentAt={formatIstTime(new Date(request.createdAt))}
          reference={request.ref}
          networkFee={null}
          estimate={estimate ? `≈ ${estimate.figure}${estimate.unit ? ` ${estimate.unit}` : ''} at today’s market` : null}
          until={lookingUntil}
        >
          {stopping ? (
            <div className={styles.confirmRow} role="group" aria-label="Stop looking">
              <p>We stop looking for {request.ref}{meeting ? ', and the other client is told' : ''}. Nothing was committed, and you can ask again any time.</p>
              <div className={styles.confirmActions}>
                <button type="button" className={shell.secondaryAction} onClick={() => void stop()} disabled={busy}>
                  {busy ? <ArcLoader size="sm" label="Stopping" tone="inherit" /> : null}
                  Stop looking
                </button>
                <button type="button" className={shell.textAction} onClick={() => setStopping(false)} disabled={busy}>
                  Keep looking
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.waitActions}>
              {!meeting ? (
                <div className={styles.lookFor} role="radiogroup" aria-label="Keep looking for">
                  <span className={styles.lookForLabel}>Keep looking for</span>
                  <span className={styles.lookForOptions}>
                    {LOOK_FOR.map((o) => (
                      <button
                        key={o.hours}
                        type="button"
                        role="radio"
                        aria-checked={o.hours === hours}
                        data-on={o.hours === hours || undefined}
                        disabled={busy || o.hours === hours || o.hours * 3_600_000 <= waitedMs + 60_000}
                        onClick={() => void lookFor(o.hours)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </span>
                </div>
              ) : null}
              <button type="button" className={`${shell.secondaryAction} ${shell.wide}`} onClick={changeAmount} disabled={busy}>
                Change the amount
              </button>
              <button type="button" className={shell.textAction} onClick={() => setStopping(true)} disabled={busy}>
                Stop looking
              </button>
            </div>
          )}
        </RequestSheet>

        {/* The quote's stage before there is a quote: the robot in its halo, what leads now, the one move. A meeting is
            the quote's own stage — the figure as a monument, its facts, the other client's time on the visor, one
            decision; a gap is a rail of two prices; the search is the radar and its facts. */}
        <div className={`${shell.brandField} ${stage.stage}`} data-searching="" data-peer={meeting || ready ? '' : undefined}>
          <div className={stage.halo} aria-hidden="true">
            <i />
          </div>
          <RobotFigure mood={mood} className={stage.robot} talk />

          <header className={stage.stageHead}>
            <span className={`${stage.chip} ${stage.peerChip}`}>
              {meeting || ready ? <MeetIcon /> : paused ? <PeerIcon /> : <span className={stage.liveDot} aria-hidden="true" />}
              <span className={stage.chipTime}>{chip}</span>
            </span>
            <span className={stage.ref}>{meeting ? meeting.ref : request.ref}</span>
          </header>

          <div className={stage.say} role="status">
            <h2 className={stage.sayTitle}>{title}</h2>
            {body ? <p className={stage.sayBody}>{body}</p> : null}
          </div>

          {deal ? (
            <>
              <div className={stage.get}>
                <span className={stage.getLabel}>You get</span>
                <span className={stage.getFigure}>
                  <Amount value={sell ? `₹${legAmount(deal.inr, 'INR')}` : cents(deal.base)} />
                  {sell ? null : <span className={stage.getUnit}>USDT</span>}
                </span>
              </div>
              <div className={stage.facts}>
                <span className={stage.fact} data-robot-target="rate">
                  <RateIcon />
                  <span>
                    <span className={stage.factFigure}>{rateOf(deal.rate)}</span> per USDT
                  </span>
                </span>
                <span className={stage.fact}>
                  {sell ? `${cents(deal.base)} USDT out` : `₹${legAmount(deal.inr, 'INR')} out`}
                </span>
                <span className={`${stage.fact} ${stage.factQuiet}`}>½ network · {cents(deal.network)} USDT</span>
              </div>
            </>
          ) : near && middle ? (
            <>
              <GapRail
                own={request.targetRate ? formatRate(Rate.parse(request.targetRate, 'CLIENT')) : (marketRate ?? 'Market')}
                ownLabel={request.targetRate ? 'You' : 'Market'}
                theirs={rateOf(near.rate)}
                theirLabel={Other}
                gap={gap ?? ''}
                middle={rateOf(middle.rate)}
              />
              <div className={stage.facts}>
                <span className={stage.fact}>
                  <MeetIcon />
                  <span>
                    You get <span className={stage.factFigure}>{sell ? `₹${legAmount(middle.deal.inr, 'INR')}` : `${cents(middle.deal.base)} USDT`}</span>
                  </span>
                </span>
                <span className={stage.fact}>{sell ? `${cents(middle.deal.base)} USDT out` : `₹${legAmount(middle.deal.inr, 'INR')} out`}</span>
                <span className={`${stage.fact} ${stage.factQuiet}`}>½ network · {cents(middle.deal.network)} USDT</span>
              </div>
            </>
          ) : near && gap ? (
            <GapRail
              own={request.targetRate ? formatRate(Rate.parse(request.targetRate, 'CLIENT')) : (marketRate ?? 'Market')}
              ownLabel={request.targetRate ? 'You' : 'Market'}
              theirs={rateOf(near.rate)}
              theirLabel={Other}
              gap={gap}
            />
          ) : askReach ? null : expect}

          {(seatOffer || seat) && !askReach ? (
            <ul className={stage.facts} aria-label="Bazaar">
              <li className={stage.fact}>
                <UsersIcon />
                <span>
                  {bazaar!.others.clients > 0 ? (
                    <>
                      <span className={stage.factFigure}>{bazaar!.others.clients}</span> {bazaar!.others.clients === 1 ? other : `${other}s`} in · {legAmount(bazaar!.others.usdt, 'USDT')} USDT
                    </>
                  ) : `No ${other}s in yet`}
                </span>
              </li>
              <li className={stage.fact}>
                <RateIcon />
                <span>
                  {sell ? 'never below' : 'never above'} <span className={stage.factFigure}>{rateOf((seat ?? seatOffer)!.bound)}</span>
                </span>
              </li>
            </ul>
          ) : !onMarket && wait && !meeting && !ready && !paused && !near && !askReach ? (
            <ul className={stage.facts} aria-label="Your wait">
              <li className={stage.fact}>
                <UsersIcon />
                <span>
                  <span className={stage.factFigure}>{online}</span> {online === 1 ? 'trader online' : 'traders online'}
                </span>
              </li>
              <li className={stage.fact}>
                <UserIcon />
                <span>
                  <span className={stage.factFigure}>{ordinal(wait.ahead + 1)}</span> in line
                </span>
              </li>
            </ul>
          ) : null}

          {/* Bhai says what he is doing about the wait, in a line (ADR 0034 addendum). Where the book leads with a figure
              to act on, the figure and its move speak for themselves. */}
          {deal || (near && (gap || middle)) || askReach ? null : (
            <RobotSays speech={waitingSpeech(request, { telegram: alerts.telegram.on, now })} live={false} ask={!paused} className={stage.says} />
          )}

          <div className={meeting ? stage.decide : stage.waitMoves}>
            {meeting ? (
              <>
                <div className={stage.decideRow} data-pair="">
                  <Countdown sentAt={new Date(meeting.yesAt)} expiresAt={new Date(meeting.yesUntil)} now={now} variant="ring" awake />
                  {meeting.role === 'MAKER' ? (
                    <button type="button" className={stage.accept} data-robot-target="cta" onClick={() => void start()} disabled={busy} aria-busy={busy || undefined}>
                      {busy ? <ArcLoader size="sm" label="Starting the deal" tone="inherit" /> : <StateRing state="lock" />}
                      <span>Start the deal</span>
                      {busy ? null : <ArrowIcon className={shell.actionIcon} />}
                    </button>
                  ) : (
                    <p className={stage.waitNote}>{night ? `It is night in India. Their hour starts at 08:00 IST and your price is held till ${formatIstTime(new Date(meeting.yesUntil))}.` : 'The deal starts the moment they say yes.'}</p>
                  )}
                </div>
                {night && meeting.role === 'MAKER' ? <p className={`${stage.waitNote} ${stage.nightNote}`}>It is night in India. Your hour starts at 08:00 IST, or start now.</p> : null}
                {meeting.role === 'MAKER' ? (
                  <button type="button" className={`${shell.textAction} ${stage.onField}`} onClick={() => void decline()} disabled={busy}>
                    Not this one
                  </button>
                ) : null}
              </>
            ) : paused ? (
              <button type="button" className={stage.accept} data-robot-target="cta" onClick={() => void resume()} disabled={busy} aria-busy={busy || undefined}>
                {busy ? <ArcLoader size="sm" label="Saving" tone="inherit" /> : <CheckIcon />}
                <span>Still looking</span>
              </button>
            ) : ready ? (
              <button type="button" className={stage.accept} data-robot-target="cta" data-meet="" onClick={() => void meet(ready.rate)} disabled={busy} aria-busy={busy || undefined}>
                {busy ? <ArcLoader size="sm" label="Saying yes" tone="inherit" /> : <MeetIcon />}
                <span>
                  {sell ? 'Sell' : 'Buy'} at {rateOf(ready.rate)}
                </span>
                {busy ? null : <ArrowIcon className={shell.actionIcon} />}
              </button>
            ) : near && middle ? (
              <>
                <button type="button" className={stage.accept} data-robot-target="cta" data-meet="middle" onClick={() => void meetHalfway(middle.rate)} disabled={busy} aria-busy={busy || undefined}>
                  {busy ? <ArcLoader size="sm" label="Saying yes" tone="inherit" /> : <MeetIcon />}
                  <span>
                    Meet in the middle<span className={stage.ctaPrice}> · {rateOf(middle.rate)}</span>
                  </span>
                  {busy ? null : <ArrowIcon className={shell.actionIcon} />}
                </button>
                <button type="button" className={`${shell.textAction} ${stage.onField}`} onClick={() => void meet(near.rate)} disabled={busy}>
                  Or {sell ? 'sell' : 'buy'} at their price · {rateOf(near.rate)}
                </button>
              </>
            ) : near ? (
              <button type="button" className={stage.accept} data-robot-target="cta" data-meet="" onClick={() => void meet(near.rate)} disabled={busy} aria-busy={busy || undefined}>
                {busy ? <ArcLoader size="sm" label="Saying yes" tone="inherit" /> : <MeetIcon />}
                <span>Meet at {rateOf(near.rate)}</span>
                {busy ? null : <ArrowIcon className={shell.actionIcon} />}
              </button>
            ) : seatOffer ? (
              <>
                <button type="button" className={stage.accept} data-robot-target="cta" data-seat="" onClick={() => void takeMySeat()} disabled={busy} aria-busy={busy || undefined}>
                  {busy ? <ArcLoader size="sm" label="Taking your seat" tone="inherit" /> : <CheckIcon />}
                  <span>Take my seat</span>
                  {busy ? null : <ArrowIcon className={shell.actionIcon} />}
                </button>
                <p className={stage.waitNote}>At the market’s rate. Leave any time before it starts.</p>
              </>
            ) : askReach ? (
              <>
                {pushable ? (
                  <button type="button" className={stage.accept} data-robot-target="cta" data-reach="push" onClick={() => void push.turnOn()} disabled={push.state === 'asking'} aria-busy={push.state === 'asking' || undefined}>
                    {push.state === 'asking' ? <ArcLoader size="sm" label="Asking your browser" tone="inherit" /> : <BellIcon />}
                    <span>Call me on this device</span>
                  </button>
                ) : null}
                {!canTelegram ? null : telegramUrl ? (
                  <a className={pushable ? stage.onFieldLink : stage.accept} data-reach="telegram" href={telegramUrl} target="_blank" rel="noreferrer">
                    <PlaneIcon />
                    <span>Open Telegram</span>
                    <ArrowIcon className={shell.actionIcon} />
                  </a>
                ) : (
                  <button type="button" className={pushable ? stage.onFieldLink : stage.accept} data-reach="telegram" onClick={() => void connectTelegram()} disabled={busy} aria-busy={busy || undefined}>
                    {busy ? <ArcLoader size="sm" label="Getting your link" tone="inherit" /> : <PlaneIcon />}
                    <span>Call me on Telegram</span>
                  </button>
                )}
                {telegramUrl ? (
                  <p className={stage.waitNote}>Press Start in the chat. I’ll see it, and this page moves on by itself.</p>
                ) : push.state === 'denied' ? (
                  <p className={stage.waitNote}>Notifications are blocked for this site in your browser, so Telegram it is.</p>
                ) : null}
              </>
            ) : readyNow ? (
              <>
                <button type="button" className={stage.accept} onClick={() => void takeReady()} disabled={busy || !destination} aria-busy={busy || undefined}>
                  {busy ? <ArcLoader size="sm" label="Getting the price" tone="inherit" /> : <BoltIcon />}
                  <span>
                    {sell ? 'Sell' : 'Buy'} {legAmount(readyNow, 'USDT')} USDT now
                  </span>
                  {busy ? null : <ArrowIcon className={shell.actionIcon} />}
                </button>
                <p className={stage.waitNote}>A trader has it ready, priced at once.</p>
              </>
            ) : null}

            {seat && !askReach ? (
              <button type="button" className={`${shell.textAction} ${stage.onField}`} onClick={() => void leaveMySeat()} disabled={busy}>
                Leave my seat
              </button>
            ) : null}
            {meeting?.role === 'MAKER' || ready || paused || askReach || seatOffer ? null : alerts.telegram.on ? (
              <p className={stage.waitTold}>
                <CheckIcon />
                Telegram{alerts.telegram.username ? ` · @${alerts.telegram.username}` : ''}
                {alerts.email ? ' and email' : ''}
              </p>
            ) : push.state === 'on' ? (
              <p className={stage.waitTold}>
                <CheckIcon />
                This browser{alerts.email ? ' and email' : ''}
              </p>
            ) : (
              <div className={stage.tellRow}>
                {pushable ? (
                  <button type="button" className={stage.onFieldLink} onClick={() => void push.turnOn()} disabled={push.state === 'asking'}>
                    <BellIcon />
                    <span>Notify me</span>
                  </button>
                ) : null}
                <Link className={stage.onFieldLink} href="/account#telegram">
                  <PlaneIcon />
                  <span>{pushable ? 'Telegram' : 'Notify me on Telegram'}</span>
                </Link>
              </div>
            )}
            {error ? (
              <p className={stage.error} role="alert">
                {error}
              </p>
            ) : null}
          </div>
          {canPlay ? <PlayStrip onPlay={onPlay} className={stage.play} /> : null}
          {askReach ? expect : null}
        </div>
      </section>
      {dialog}
    </>
  );
}
