'use client';

import { type CSSProperties, type RefObject, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Rate, seatBoundMicro } from '@inrp2p/kernel';
import type { ExchangeView } from '@inrp2p/portal';
import { dealPath } from '../../../components/asked-deal.ts';
import { figureEms } from '../../../components/figure.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { hourOf } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { requestQuoteAction } from '../../../server/actions/client.ts';
import { takeSeatAction } from '../../../server/actions/peer.ts';
import type { Protection } from '../../../server/client.ts';
import { marketEstimate } from '../../(public)/_landing/estimate.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { Key } from '../_window/Key.tsx';
import { Lit } from '../_window/Lights.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { SecondFactor } from '../_workspace/SecondFactor.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { AddPlace, useAdding } from './AddPlace.tsx';
import { Amounts } from './Amounts.tsx';
import { type Side, hasAmount, pressed } from './figures.ts';
import { Keypad, useThumb } from './Keypad.tsx';
import { AddLine, MoneyTo } from './MoneyTo.tsx';
import { placesOf } from './places.ts';
import { paise } from './print.ts';
import type { Direction, RequestDraft } from './ExchangeScreen.tsx';
import s from './slip.module.css';

export interface Who {
  readonly isAdmin: boolean;
  /** What protects this person's changes (ADR 0026). */
  readonly protection: Protection;
  readonly email: string;
  readonly clientName: string;
}

/** The next time buyers and sellers meet (ADR 0054), while Bazaar is on. */
export interface Meeting {
  readonly at: string;
  readonly openNow: boolean;
}

/** The field the window's keys type into. */
export type PadField = Side | 'RATE';
type When = 'now' | 'session' | 'own';

/** Sizes people usually ask for, one tap each, until an amount is written. */
const QUICK = ['100', '500', '1000', '5000'];

/** A person's own price as it is typed: digits and one point, four places at most (ADR 0033: a bound, never a worse price). */
const sanitizeRate = (raw: string): string | null => {
  const v = raw.replace(/[^\d.]/g, '');
  return /^\d{0,4}(\.\d{0,4})?$/.test(v) ? v : null;
};

/**
 * The slip as it is written (UX_FLOWS F1): how much, what it comes to today, when, and where the money goes. Either
 * figure can be typed. Nothing here is a price — what the slip shows is the market's rate and says so; the key asks for
 * the real one, and Bhai holds it on this same slip.
 *
 * When is the person's to choose: now; the evening hour when buyers and sellers meet (Bazaar, shown only while it is on);
 * or their own price, which Bhai keeps looking for.
 *
 * On a phone the amount is typed on the window's own keys (`pad`), with the slip still in sight over them. A person with
 * nowhere to be paid is not stopped with a warning: the line where the money goes offers to add it, in a sheet over the
 * slip, which keeps its amount.
 */
export function SellForm({ view, draft, who, words: x, rates, meeting, serial, pad, onPad }: {
  view: ExchangeView;
  draft?: RequestDraft | undefined;
  who: Who;
  words: ExchangeWords;
  /** The market's rate for each side, or null while it is not known. */
  rates: Readonly<Record<Direction, string | null>>;
  meeting: Meeting | null;
  serial: string;
  pad: PadField | null;
  onPad: (field: PadField | null) => void;
}) {
  const { lang } = useWindow();
  const { run, busy, error, dialog } = useCommand();
  const [direction, setDirection] = useState<Direction>(draft?.direction ?? 'SELL_USDT');
  const [fixed, setFixed] = useState<Side>(draft?.fixedSide ?? 'BASE');
  const [amount, setAmount] = useState(draft?.amount ?? '');
  const [when, setWhen] = useState<When>(draft?.targetRate || draft?.own ? 'own' : 'now');
  const [target, setTarget] = useState(draft?.targetRate ?? '');
  const [missing, setMissing] = useState<'amount' | 'own' | null>(null);
  const [securing, setSecuring] = useState(false);
  const thumb = useThumb();
  const base = useRef<HTMLInputElement>(null);
  const quote = useRef<HTMLInputElement>(null);
  const own = useRef<HTMLInputElement>(null);
  const id = useId();

  const sell = direction === 'SELL_USDT';
  const side = sell ? 'sell' : 'buy';
  const places = placesOf(view.destinations);
  const { banks, wallets } = places;
  const [bankId, setBankId] = useState(banks[0]?.id ?? '');
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? '');
  const options = sell ? banks : wallets;
  const to = (options.find((v) => v.id === (sell ? bankId : walletId)) ?? options[0])?.id ?? '';
  // Buying, the rupees leave an account of the person's own that is on file — asked for before the price, not once the
  // seller's USDT is locked and the time to pay is running (ADR 0029, 0030).
  const noPayFrom = !sell && places.payFrom.length === 0;
  const sheet = useAdding(banks.length + view.destinations.wallets.length);
  const fresh = who.isAdmin && !who.protection.canConfirm && banks.length === 0 && wallets.length === 0;

  // When: now, the hour they meet, or a price of one's own. The meeting is offered while there is a market to keep its
  // bound to; without one the slip goes back to now.
  const market = rates[direction];
  const bound = market ? Rate.ofMicro(seatBoundMicro(direction, Rate.parse(market, 'REFERENCE').micro), 'CLIENT').toDecimalString() : null;
  const session = meeting && bound ? meeting : null;
  const chosen: When = when === 'session' && !session ? 'now' : when;
  const hour = session ? hourOf(session.at, lang) : '';

  // The other figure, about: at the market's rate for this side, or at the person's own price once it is written.
  const rate = chosen === 'own' && hasAmount(target) ? target.replace(/\.$/, '') : market;
  const written = hasAmount(amount);
  const rupees = fixed === 'QUOTE' ? amount : (marketEstimate(amount, rate)?.rupees.replaceAll(',', '') ?? '');
  const usdt = fixed === 'BASE' ? amount : written && rate ? (Number(amount) / Number(rate)).toFixed(2).replace(/\.?0+$/, '') : '';
  const each = marketEstimate('1', market)?.rate ?? null;

  const fields: Record<PadField, RefObject<HTMLInputElement | null>> = { BASE: base, QUOTE: quote, RATE: own };
  const put = (next: Side, value: string | null) => {
    if (value === null || (value === amount && next === fixed)) return;
    setFixed(next);
    setAmount(value);
    if (hasAmount(value)) setMissing(null);
    robotCues.emit({ kind: 'value' });
  };
  const putRate = (value: string | null) => {
    if (value === null) return;
    setTarget(value);
    if (hasAmount(value)) setMissing(null);
  };
  const type = (key: string) => {
    if (pad === 'RATE') return putRate(sanitizeRate(target + key));
    const field: Side = pad ?? 'BASE';
    put(field, pressed(field, amount, field === fixed, key));
  };
  const rub = () => {
    if (pad === 'RATE') return putRate(target.slice(0, -1));
    const field: Side = pad ?? 'BASE';
    put(field, field === fixed ? amount.slice(0, -1) : '');
  };
  const open = (field: PadField) => () => {
    if (thumb) onPad(field);
  };
  const ask = (field: PadField) => {
    if (thumb) onPad(field);
    requestAnimationFrame(() => fields[field].current?.focus());
  };
  // The keys come up under the field that has the caret; closed, no field keeps it.
  useEffect(() => {
    if (pad === null && thumb && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  }, [pad, thumb]);

  const submit = async () => {
    if (to === '' || noPayFrom) {
      if (who.isAdmin) sheet.add(to === '' && !sell ? 'wallet' : 'bank');
      return;
    }
    if (!written) {
      setMissing('amount');
      robotCues.emit({ kind: 'problem' });
      return ask(fixed);
    }
    if (chosen === 'own' && !hasAmount(target)) {
      setMissing('own');
      robotCues.emit({ kind: 'problem' });
      return ask('RATE');
    }
    robotCues.emit({ kind: 'wait', on: true });
    const out = await run(x.form.go, (key) =>
      requestQuoteAction({ direction, fixedSide: fixed, amount, targetRate: chosen === 'own' ? target : null, ...(sell ? { bankAccountId: to } : { walletId: to }) }, key),
    );
    robotCues.emit({ kind: 'wait', on: false });
    robotCues.emit(out.ok ? { kind: 'submitted' } : { kind: 'problem' });
    if (!out.ok) return;
    onPad(null);
    // A place for the meeting is kept with the bound printed on the slip; a price that came at once is shown instead.
    if (chosen === 'session' && bound && out.result.outcome === 'WAITING') await run(x.wait.seatKey, (key) => takeSeatAction({ requestRef: out.result.ref, bound }, key));
  };

  // This slip as an address: whoever goes to Telegram from it, to protect the account, comes back to what they wrote.
  const here = dealPath({ direction, amount, inr: fixed === 'QUOTE', rate: chosen === 'own' ? target : undefined });

  const go = to === '' ? (sell ? x.form.goBank : x.form.goWallet) : noPayFrom ? x.form.goBank : chosen === 'session' ? say(x.form.goSession, { time: hour }) : chosen === 'own' && hasAmount(target) ? say(x.form.goOwn, { rate: target.replace(/\.$/, '') }) : x.form.go;
  const key = (tone?: 'black') => (
    <Key type="submit" form={id} tone={tone} busy={busy} busyLabel={x.form.sending} disabled={(to === '' || noPayFrom) && !who.isAdmin} data-testid="ask-price">
      {busy ? x.form.sending : go}
    </Key>
  );
  const mode = thumb ? 'none' : 'decimal';

  return (
    <>
      <form
        id={id}
        className={`${w.slip} ${s.form}`}
        aria-label={x.page}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Notice view={view} words={x} />
        <div className={w.head}>
          <div className={s.tabs} role="group" aria-label={x.page}>
            {(['SELL_USDT', 'BUY_USDT'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === direction}
                onClick={() => {
                  if (d === direction) return;
                  setDirection(d);
                  setMissing(null);
                  robotCues.emit({ kind: 'direction', direction: d });
                }}
              >
                {d === 'SELL_USDT' ? x.tabs.sell : x.tabs.buy}
              </button>
            ))}
          </div>
          <span className={w.serial} aria-hidden="true">
            {serial}
          </span>
        </div>

        <Amounts
          id={id}
          side={side}
          usdt={usdt}
          rupees={rupees}
          fixed={fixed}
          about={fixed === 'QUOTE' && written}
          known={rate !== null}
          onKeys={pad === 'RATE' ? null : pad}
          thumb={thumb}
          missing={missing === 'amount' ? x.form.missing : null}
          label={(fixed === 'QUOTE' ? x.form.exact : x.form.get)[side]}
          noRate={x.form.noRate}
          quick={QUICK}
          words={x.form}
          base={base}
          quote={quote}
          onOpen={(field) => open(field)()}
          onPut={put}
        />

        <div className={s.when}>
          <div className={s.board} role="radiogroup" aria-label={x.form.when}>
            {([['now', x.form.now], ...(session ? [['session', lang === 'hi' ? `${hour} बजे` : hour] as const] : []), ['own', x.form.own]] as readonly (readonly [When, string])[]).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={chosen === k}
                onClick={() => {
                  setWhen(k);
                  setMissing(null);
                  if (k === 'own') ask('RATE');
                }}
              >
                <Lit text={label} lang={lang} />
              </button>
            ))}
          </div>
          {chosen === 'own' ? (
            <div className={s.own} data-missing={missing === 'own' || undefined}>
              <label>
                <span>{x.form.ownLabel[side]}</span>
                <span className={`${w.num} ${s.ownField}`} data-on={pad === 'RATE' || undefined}>
                  ₹
                  <input
                    ref={own}
                    value={target}
                    inputMode={mode}
                    autoComplete="off"
                    placeholder={each ?? '100.00'}
                    style={{ '--ems': figureEms(target || (each ?? '100.00')).toFixed(2) } as CSSProperties}
                    onFocus={open('RATE')}
                    onChange={(e) => putRate(sanitizeRate(e.target.value))}
                    aria-invalid={missing === 'own' || undefined}
                    enterKeyHint="go"
                  />
                </span>
                <span>{x.form.ownUnit}</span>
              </label>
              {missing === 'own' ? (
                <p className={s.missing} role="alert">
                  {x.form.missingOwn}
                </p>
              ) : (
                <p>{x.form.ownLine}</p>
              )}
            </div>
          ) : chosen === 'session' ? (
            <p>{say((session!.openNow ? x.form.sessionNow : x.form.session)[side], { time: hour, bound: paise(bound)! })}</p>
          ) : (
            <p className={s.each}>
              {each ? (
                <>
                  <span>{say(x.form.each, { rate: each })}</span>
                  <span>{x.form.market}</span>
                </>
              ) : (
                x.form.noRate
              )}
            </p>
          )}
        </div>

        <MoneyTo sell={sell} places={places} value={to} onPick={sell ? setBankId : setWalletId} canAdd={who.isAdmin} clientName={who.clientName} onAdd={sheet.add} words={x.form}>
          {fresh ? <AddLine title={x.form.secure} note={x.form.secureNote} onAdd={() => setSecuring(true)} /> : null}
        </MoneyTo>

        <div className={s.go}>{key()}</div>
        {error ? (
          <p className={s.missing} role="alert">
            {error}
          </p>
        ) : null}
        <span className={w.zig} aria-hidden="true" />
      </form>
      {pad ? (
        <div className={s.keysUp}>
          <Keypad words={x.form} point={pad === 'RATE'} onKey={type} onDelete={rub} />
          {key('black')}
        </div>
      ) : null}
      {dialog}
      <Sheet open={securing} onClose={() => setSecuring(false)} eyebrow="Getting started" title="A second way to confirm" description="Your Telegram or an authenticator app confirms the changes that matter.">
        <SecondFactor protection={who.protection} email={who.email} returnTo={here} onDone={() => setSecuring(false)} />
      </Sheet>
      <AddPlace sheet={sheet} sell={sell} who={who} first={{ bank: banks.length === 0, wallet: view.destinations.wallets.length === 0 }} next="exchange" returnTo={here} />
    </>
  );
}

/** What became of the last slip, printed over the new one until it is written. */
function Notice({ view, words: x }: { view: ExchangeView; words: ExchangeWords }) {
  const request = view.request;
  const line =
    request?.status === 'DECLINED' && request.noPrice
      ? { text: x.notice.nobody, href: request.waitingUntil === null ? `/exchange?again=${encodeURIComponent(request.ref)}` : null, act: x.notice.again }
      : request?.status === 'DECLINED'
        ? { text: `${say(x.notice.declined, { ref: request.ref })}${request.statusReason ? ` ${request.statusReason}` : ''}`, href: null, act: '' }
        : view.makerDealRef
          ? { text: say(x.notice.running, { ref: view.makerDealRef }), href: `/deals/${view.makerDealRef}`, act: x.notice.open }
          : view.openTradeRef
            ? { text: say(x.notice.running, { ref: view.openTradeRef }), href: `/trades/${view.openTradeRef}`, act: x.notice.open }
            : null;
  if (!line) return null;
  return (
    <p className={s.notice} role="status">
      {line.text}{' '}
      {line.href ? (
        <Link className={w.text} href={line.href}>
          {line.act}
        </Link>
      ) : null}
    </p>
  );
}
