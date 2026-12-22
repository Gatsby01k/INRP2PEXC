'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Money, Rate, isAwakeIst } from '@inrp2p/kernel';
import type { ExchangeView } from '@inrp2p/portal';
import { formatRate, rupeesInWords } from '@inrp2p/ui/format';
import { useCommand } from '../../../components/useCommand.tsx';
import { Line, Serial, Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { clock, dayMonth, daysBetween, hourOf } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { requestQuoteAction, withdrawRequestAction } from '../../../server/actions/client.ts';
import { declinePeerAction, leaveSeatAction, meetMiddleAction, meetPeerAction, setWaitAction, startPeerAction, stillLookingAction, takeSeatAction } from '../../../server/actions/peer.ts';
import { startTelegramLinkAction } from '../../../server/actions/telegram.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { PlayStrip } from '../_play/PlayStrip.tsx';
import { openRobot } from '../_robot/open.ts';
import { Rupees, Tether } from '../_window/Figure.tsx';
import { Key, Keys, Sure } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { legAmount } from './amounts.ts';
import { placeOf } from './print.ts';
import type { usePush } from './usePush.ts';
import { waitingLead } from './waiting.ts';
import s from './slip.module.css';

/** How the client hears that its price is ready: its Telegram, when linked, its email, when it has a real one, and this browser. */
export interface WaitingAlerts {
  /** `bot`: the deployment has a Telegram bot, so a chat can be linked from here. */
  readonly telegram: { readonly on: boolean; readonly username: string | null; readonly bot?: boolean };
  readonly email: string | null;
  /** ADR 0033 §2.6: the deployment's Web Push key, when it has one — the browser can then be told too. */
  readonly pushKey?: string | null;
}

const HOURS = [1, 24, 72, 168] as const;
const plain = (decimal: string): string => formatRate(Rate.parse(decimal, 'CLIENT')).replace('₹', '');
/** USDT to the cent, never rounded up: what a person reads; the deal carries every decimal. */
const cents = (usdt: string): string => legAmount(usdt.replace(/^(\d+\.\d{2})\d+$/, '$1'), 'USDT');

/** What leads a waiting slip, one thing at a time (`waitingLead`), and what its page may say and offer because of it. */
export function useWait({ view, alerts, push }: { view: ExchangeView; alerts: WaitingAlerts; push: ReturnType<typeof usePush> }) {
  const request = view.request!;
  const lead = waitingLead(request);
  const { meeting, paused, ready, near, readyNow } = lead;
  const market = request.waiting?.on === 'MARKET';
  const bazaar = request.bazaar?.on ? request.bazaar : null;
  const quiet = !meeting && !paused && !ready && !near && !market;
  const seatOffer = quiet && !readyNow && bazaar?.offer ? bazaar.offer : null;
  const seat = quiet && bazaar?.seat ? bazaar.seat : null;
  // ADR 0047: somewhere Bhai can call. Asked once this browser is known, and only while nothing else leads the slip.
  const pushable = push.state === 'off' || push.state === 'asking';
  const canTelegram = alerts.telegram.bot !== false;
  const reachable = alerts.telegram.on || push.state === 'on';
  const call = push.ready && !reachable && (pushable || canTelegram) && quiet && !readyNow && !seatOffer;
  const kind = meeting ? (meeting.role === 'MAKER' ? 'maker' : 'taker') : paused ? 'missed' : ready ? 'ready' : near ? 'near' : market ? 'market' : seatOffer ? 'offer' : seat ? 'seated' : readyNow ? 'part' : 'looking';
  return { ...lead, request, bazaar, seatOffer, seat, call, pushable, canTelegram, kind } as const;
}
export type Wait = ReturnType<typeof useWait>;

/**
 * The slip while no price has come (ADR 0032, 0033, 0047, 0054): what was asked, what happens now, when it closes — and,
 * whenever somebody is there to deal with, that person's price with the one key that takes it. One thing leads at a time:
 * another client's yes waiting for this one's start; this one's yes waiting for theirs; a pause after a missed meeting; a
 * client ready at a price that works, or close to it; the next hour buyers and sellers meet; or simply the wait.
 *
 * Every figure is one of record; what comes from the market is said as about.
 */
export function WaitSlip({ wait, view, alerts, push, now, rate, words: x, onPlay }: {
  wait: Wait;
  view: ExchangeView;
  alerts: WaitingAlerts;
  push: ReturnType<typeof usePush>;
  now: number;
  /** The market's rate for this side, or null while it is not known. */
  rate: string | null;
  words: ExchangeWords;
  onPlay: () => void;
}) {
  const router = useRouter();
  const { lang, frame } = useWindow();
  const { run, busy, error, dialog } = useCommand();
  const [closing, setClosing] = useState(false);
  // The link that hands this account to the bot, once asked for: the second tap opens Telegram.
  const [telegramUrl, setTelegramUrl] = useState<string | null>(null);
  const { request, meeting, ready, near, middle, paused, actionable, readyNow, bazaar, seatOffer, seat, call, pushable, canTelegram, kind } = wait;
  const sell = request.direction === 'SELL_USDT';
  const side = sell ? 'sell' : 'buy';
  const other = x.other[side];
  const fill = (line: string, values: Record<string, string | number> = {}) => {
    const text = say(line, { other, ...values });
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const to = placeOf(request.destination, view.destinations);
  const own = request.targetRate;
  const until = request.waiting?.until ?? request.waitingUntil!;
  const since = Date.parse(request.waiting?.since ?? request.createdAt);

  // The other side of the deal, about, at the market's rate for this direction.
  const known = rate !== null && Number(rate) > 0;
  const about = !known ? null : request.currency === 'USDT' ? `₹${legAmount(String(Math.round(Number(request.amount) * Number(rate))), 'INR')}` : `${legAmount((Number(request.amount) / Number(rate)).toFixed(2), 'USDT')} USDT`;

  const after = (ok: boolean) => robotCues.emit(ok ? { kind: 'submitted' } : { kind: 'problem' });
  const close = async (then?: () => void) => {
    const out = await run(x.wait.close, (key) => withdrawRequestAction({ requestRef: request.ref }, key));
    if (!out.ok) return after(false);
    setClosing(false);
    then?.();
  };
  // A price of one's own is a new slip with the same amount: this one closes and the form comes back filled in.
  const setPrice = () => void close(() => router.push(`/exchange?again=${encodeURIComponent(request.ref)}&own=1`));
  const start = async () => {
    if (!meeting) return;
    const out = await run(x.wait.start, (key) => startPeerAction({ matchRef: meeting.ref }, key));
    robotCues.emit(out.ok ? { kind: 'lock' } : { kind: 'problem' });
    if (out.ok && meeting.orderRef) router.push(`/deals/${encodeURIComponent(meeting.orderRef)}`);
  };
  const meet = async (at: string) => after((await run(say(x.wait.readyKey[side], { rate: plain(at) }), (key) => meetPeerAction({ requestRef: request.ref, rate: at }, key))).ok);
  const meetHalf = async (at: string) => after((await run(say(x.wait.middleKey, { rate: plain(at) }), (key) => meetMiddleAction({ requestRef: request.ref, rate: at }, key))).ok);
  const refuse = async () => meeting && after((await run(x.wait.notThis, (key) => declinePeerAction({ matchRef: meeting.ref }, key))).ok);
  const resume = async () => after((await run(x.wait.still, (key) => stillLookingAction({ requestRef: request.ref }, key))).ok);
  const keepFor = async (hours: number) => after((await run(x.wait.keep, (key) => setWaitAction({ requestRef: request.ref, hours }, key))).ok);
  const sit = async () => {
    if (!seatOffer) return;
    const out = await run(x.wait.seatKey, (key) => takeSeatAction({ requestRef: request.ref, bound: seatOffer.own ? null : seatOffer.bound }, key));
    robotCues.emit(out.ok ? { kind: 'lock' } : { kind: 'problem' });
  };
  const leave = async () => after((await run(x.wait.leave, (key) => leaveSeatAction({ requestRef: request.ref }, key))).ok);
  // Asking for what is ready replaces this slip (one live slip at a time) and is priced at once.
  const place = sell ? view.destinations.banks.find((b) => request.destination.includes(b.last4))?.id : view.destinations.wallets.find((v) => request.destination.includes(v.address.slice(-4)))?.id;
  const takePart = async () => {
    if (!readyNow || !place) return;
    robotCues.emit({ kind: 'wait', on: true });
    const out = await run(say(x.wait.partKey[side], { usdt: legAmount(readyNow, 'USDT') }), (key) =>
      requestQuoteAction({ direction: request.direction, fixedSide: 'BASE', amount: readyNow, targetRate: null, ...(sell ? { bankAccountId: place } : { walletId: place }) }, key),
    );
    robotCues.emit({ kind: 'wait', on: false });
    after(out.ok);
  };
  const connect = async () => {
    const out = await run(x.wait.callTelegram, (key) => startTelegramLinkAction(key));
    if (out.ok) setTelegramUrl(out.result.url);
  };
  // While the person is pressing Start in Telegram, the page looks again by itself and the question goes away.
  const linking = telegramUrl !== null && !alerts.telegram.on;
  useEffect(() => {
    if (!linking) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [linking, router]);
  // Somebody to deal with is news to Bhai the moment they are there.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (actionable && actionable !== seen.current) robotCues.emit({ kind: 'rate' });
    seen.current = actionable;
  }, [actionable]);

  // ADR 0047: an hour of a person's runs while India is awake; in the night it stands still, and the slip says so.
  const night = meeting ? !isAwakeIst(now) : false;
  const gap = near && own ? (() => {
    const a = Rate.parse(near.rate, 'CLIENT').micro;
    const c = Rate.parse(own, 'CLIENT').micro;
    return plain(Rate.ofMicro(a > c ? a - c : c - a, 'CLIENT').toDecimalString());
  })() : null;
  const hour = bazaar ? hourOf(bazaar.at, lang) : '';
  const deal = meeting ? { base: meeting.base, inr: meeting.inr, network: meeting.network, rate: meeting.rate } : ready?.deal ? { ...ready.deal, rate: ready.rate } : middle ? { ...middle.deal, rate: middle.rate } : null;
  const day = daysBetween(now, until);
  const when = day <= 0 ? x.wait.today : day === 1 ? x.wait.tomorrow : dayMonth(until, lang);

  const title = {
    maker: fill(meeting?.halfway ? x.wait.makerHalf : x.wait.maker),
    taker: fill(x.wait.taker),
    missed: fill(x.wait.missed),
    ready: fill(x.wait.ready),
    near: middle ? fill(x.wait.middle) : gap ? fill(x.wait.near, { gap }) : fill(x.wait.ready),
    market: x.wait.paused,
    offer: bazaar?.openNow ? x.wait.seatNow : say(x.wait.seat, { time: hour }),
    seated: bazaar?.openNow ? x.wait.seatedNow : say(x.wait.seated, { time: hour }),
    part: x.asking.title,
    looking: x.asking.title,
  }[kind];

  const key = (label: string, act: () => void, extra: { disabled?: boolean; test?: string } = {}) => (
    <Key onClick={act} busy={busy && !closing} busyLabel={label} disabled={extra.disabled} data-testid={extra.test}>
      {label}
    </Key>
  );
  // The slip's own move, right under what it is about.
  const move: ReactNode =
    kind === 'maker' ? key(x.wait.start, () => void start(), { test: 'start-deal' })
    : kind === 'missed' ? key(x.wait.still, () => void resume())
    : ready ? key(say(x.wait.readyKey[side], { rate: plain(ready.rate) }), () => void meet(ready.rate), { test: 'meet' })
    : near && middle ? (
      <>
        {key(say(x.wait.middleKey, { rate: plain(middle.rate) }), () => void meetHalf(middle.rate), { test: 'meet-middle' })}
        <button type="button" className={`${w.text} ${s.or}`} onClick={() => void meet(near.rate)} disabled={busy}>
          {say(x.wait.middleOr[side], { rate: plain(near.rate) })}
        </button>
      </>
    )
    : near ? key(say(x.wait.nearKey, { rate: plain(near.rate) }), () => void meet(near.rate), { test: 'meet' })
    : seatOffer ? (
      <>
        {key(x.wait.seatKey, () => void sit(), { test: 'take-seat' })}
        <p className={s.under}>{x.wait.seatNote}</p>
      </>
    )
    : readyNow ? (
      <>
        {key(say(x.wait.partKey[side], { usdt: legAmount(readyNow, 'USDT') }), () => void takePart(), { disabled: !place })}
        <p className={s.under}>{x.wait.partNote}</p>
      </>
    )
    : null;

  const rest = alerts.telegram.on ? x.wait.restTelegram : push.state === 'on' ? x.wait.restPhone : alerts.email ? say(x.wait.restEmail, { email: alerts.email }) : x.wait.restNone;
  const waited = now - since;
  const chosen = request.waiting?.waitHours ?? 24;

  return (
    <>
      <Slip data-feed="" aria-labelledby="slip-title" tone="hatch" key={`${request.ref}:${kind}`} data-testid="wait-slip" data-kind={kind} data-ask={meeting ? '' : undefined}>
        <div className={w.head}>
          <h2 id="slip-title" className={w.title}>
            {title}
          </h2>
          <Serial of={meeting ? meeting.ref : request.ref} />
        </div>

        {deal ? (
          <>
            <Rupees value={legAmount(deal.inr, 'INR')} />
            <p className={w.words}>{rupeesInWords(Money.parse(deal.inr, 'INR'), lang === 'hi' ? 'hi' : 'en')}</p>
            <p className={s.sub}>{say(x.wait.give[side], { rate: plain(deal.rate), usdt: cents(deal.base) })}</p>
          </>
        ) : (
          <>
            {request.currency === 'USDT' ? <Tether value={legAmount(request.amount, 'USDT')} /> : <Rupees value={legAmount(request.amount, 'INR')} />}
            <p className={s.sub}>{about && !paused ? say(x.wait.about, { to, about }) : say(x.wait.to, { to })}</p>
          </>
        )}

        {move ? <div className={s.go}>{move}</div> : null}
        {error ? (
          <p className={s.missing} role="alert">
            {error}
          </p>
        ) : null}

        {near ? (
          <dl className={w.fields}>
            <div className={w.field}>
              <dt>{own ? x.wait.yours : x.wait.marketIs}</dt>
              <dd className={w.num}>₹{own ? plain(own) : known ? plain(rate) : '—'}</dd>
            </div>
            <div className={w.field}>
              <dt>{x.wait.theirs}</dt>
              <dd className={w.num}>₹{plain(near.rate)}</dd>
            </div>
          </dl>
        ) : null}
        {deal ? <p className={s.fee}>{say(x.wait.half, { fee: cents(deal.network) })}</p> : null}

        <ol className={w.lines} role="status">
          {meeting || ready || near ? null : (
            <Line time={clock(request.createdAt, lang)} dateTime={request.createdAt} note={x.wait.slipNote}>
              {x.wait.slip}
            </Line>
          )}
          {kind === 'maker' ? (
            <Line time={clock(meeting!.yesAt, lang)} dateTime={meeting!.yesAt} note={night ? x.wait.night : null}>
              {x.wait.makerNote}
            </Line>
          ) : kind === 'taker' ? (
            <Line time={x.wait.now} state="live">
              {night ? say(x.wait.takerNight, { time: clock(meeting!.yesUntil, lang) }) : x.wait.takerNote}
            </Line>
          ) : kind === 'missed' ? (
            <Line time={x.wait.now} state="plain">
              {x.wait.missedNote}
            </Line>
          ) : kind === 'market' ? (
            <Line time={x.wait.now} state="live">
              {x.wait.pausedNote}
            </Line>
          ) : bazaar && (seatOffer || seat) ? (
            <Line time={bazaar.openNow ? x.wait.now : hour} state={seat ? 'live' : 'plain'} note={say(x.wait.seatBound[side], { rate: plain((seat ?? seatOffer)!.bound) })}>
              {bazaar.others.clients > 0 ? say(x.wait.seatIn, { count: bazaar.others.clients, usdt: legAmount(bazaar.others.usdt, 'USDT') }) : x.wait.seatEmpty}
            </Line>
          ) : kind === 'part' ? (
            <Line time={x.wait.now} state="live">
              {say(x.wait.part, { usdt: legAmount(readyNow!, 'USDT') })}
            </Line>
          ) : kind === 'looking' ? (
            <Line time={x.wait.now} state="live" note={x.wait.firstNote}>
              {x.wait.first}
            </Line>
          ) : null}
          {meeting ? null : (
            <Line time={when} state="next" note={x.wait.closesNote}>
              {say(x.wait.closes, { time: clock(until, lang) })}
            </Line>
          )}
        </ol>

        {meeting ? null : (
          <div className={s.keep}>
            <span id="keep-for">{x.wait.keep}</span>
            <div role="radiogroup" aria-labelledby="keep-for">
              {HOURS.map((h, i) => (
                <button key={h} type="button" role="radio" aria-checked={h === chosen} disabled={busy || (h !== chosen && h * 3_600_000 <= waited + 60_000)} onClick={() => h !== chosen && void keepFor(h)}>
                  {x.wait.for[i]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className={w.hatch}>
          {call ? (
            <>
              <b>{x.wait.call}</b>
              {fill(x.wait.callNote)}
              <div className={s.call}>
                {pushable ? (
                  <Key tone="black" size="md" onClick={() => void push.turnOn()} busy={push.state === 'asking'} busyLabel={x.wait.callPhone}>
                    {x.wait.callPhone}
                  </Key>
                ) : null}
                {!canTelegram ? null : telegramUrl ? (
                  <a className={w.key} data-tone={pushable ? 'paper' : 'black'} data-size="md" href={telegramUrl} target="_blank" rel="noreferrer">
                    {x.wait.callOpen}
                  </a>
                ) : (
                  <Key tone={pushable ? 'paper' : 'black'} size="md" onClick={() => void connect()} busy={busy} busyLabel={x.wait.callTelegram}>
                    {x.wait.callTelegram}
                  </Key>
                )}
              </div>
              {telegramUrl ? <small>{x.wait.callStart}</small> : push.state === 'denied' ? <small>{x.wait.callBlocked}</small> : null}
            </>
          ) : kind === 'maker' || ready || near ? (
            // Their move is on the slip: what the key does, and that nothing has moved until it is pressed.
            <>
              <b>{x.quote.still}</b>
              {kind === 'maker' ? x.quote.next[side] : fill(x.wait.askNext)}
            </>
          ) : seat ? (
            <>
              <b>{x.wait.rest}</b>
              {x.wait.seatedNote[side]}{' '}
              <button type="button" className={w.text} onClick={() => void leave()} disabled={busy}>
                {x.wait.leave}
              </button>
            </>
          ) : (
            <>
              <b>{x.wait.rest}</b>
              {rest}
            </>
          )}
        </div>
      </Slip>

      {closing ? (
        <Sure ask={x.wait.closeAsk} yes={x.wait.closeYes} keep={x.wait.closeKeep} busy={busy} onYes={() => void close()} onKeep={() => setClosing(false)} />
      ) : (
        <Keys pair>
          {kind === 'maker' ? (
            <Key tone="paper" size="md" onClick={() => void refuse()} disabled={busy}>
              {x.wait.notThis}
            </Key>
          ) : meeting ? (
            <Key tone="paper" size="md" onClick={() => openRobot()}>
              {frame.askBhai}
            </Key>
          ) : (
            <Key tone="paper" size="md" onClick={setPrice} disabled={busy}>
              {x.wait.setPrice}
            </Key>
          )}
          <Key tone="paper" size="md" onClick={() => setClosing(true)} disabled={busy}>
            {x.wait.close}
          </Key>
        </Keys>
      )}
      {!call && (kind === 'looking' || kind === 'market' || kind === 'seated' || kind === 'taker') ? (
        <div className={s.play}>
          <PlayStrip onPlay={onPlay} />
        </div>
      ) : null}
      {dialog}
    </>
  );
}
