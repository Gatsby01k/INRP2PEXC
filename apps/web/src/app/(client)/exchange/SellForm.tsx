'use client';

import { type CSSProperties, type RefObject, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Money, Rate, seatBoundMicro } from '@inrp2p/kernel';
import type { ExchangeView } from '@inrp2p/portal';
import { groupDigits, rupeesInWords, sanitizeAmountInput, shortenAddress } from '@inrp2p/ui/format';
import { amountField } from '../../../components/amount-field.ts';
import { figureEms, wideEms } from '../../../components/figure.ts';
import { BankMark, TetherMark } from '../../../components/PayMarks.tsx';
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
import { AddDestination, type DestinationKind } from '../destinations/AddDestination.tsx';
import { Key } from '../_window/Key.tsx';
import { Lit } from '../_window/Lights.tsx';
import { useWindow } from '../_window/words.tsx';
import { SecondFactor } from '../_workspace/SecondFactor.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { Keypad, useThumb } from './Keypad.tsx';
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

type Side = 'BASE' | 'QUOTE';
/** The field the window's keys type into. */
export type PadField = Side | 'RATE';
type When = 'now' | 'session' | 'own';

const hasAmount = (value: string): boolean => /[1-9]/.test(value);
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
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState<DestinationKind | null>(null);
  const [securing, setSecuring] = useState(false);
  const thumb = useThumb();
  const base = useRef<HTMLInputElement>(null);
  const quote = useRef<HTMLInputElement>(null);
  const own = useRef<HTMLInputElement>(null);
  const id = useId();

  const sell = direction === 'SELL_USDT';
  const side = sell ? 'sell' : 'buy';
  const banks = view.destinations.banks;
  const wallets = view.destinations.wallets.filter((v) => v.purpose !== 'SOURCE');
  const [bankId, setBankId] = useState(banks[0]?.id ?? '');
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? '');
  const bank = banks.find((v) => v.id === bankId) ?? banks[0];
  const wallet = wallets.find((v) => v.id === walletId) ?? wallets[0];
  const to = (sell ? bank?.id : wallet?.id) ?? '';
  // Buying, the rupees leave an account of the person's own that is on file — asked for before the price, not once the
  // seller's USDT is locked and the time to pay is running (ADR 0029, 0030).
  const upi = view.destinations.upiIds.filter((u) => u.status === 'ACTIVE');
  const noPayFrom = !sell && banks.length === 0 && upi.length === 0;
  // An account just added in the sheet: the sheet goes once the slip under it has the account printed, not before.
  const places = banks.length + view.destinations.wallets.length;
  const [before, setBefore] = useState<number | null>(null);
  if (before !== null && places > before) {
    setBefore(null);
    setAdding(null);
  }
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
    // The figure being written goes on; the other one starts afresh from the first key.
    const field: Side = pad ?? 'BASE';
    const now = field === fixed ? amount : '';
    put(field, sanitizeAmountInput(now === '0' ? key.replace(/^0+/, '') : now + key, field === 'BASE' ? 'USDT' : 'INR'));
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
      if (who.isAdmin) setAdding(to === '' && !sell ? 'wallet' : 'bank');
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

  const go = to === '' ? (sell ? x.form.goBank : x.form.goWallet) : noPayFrom ? x.form.goBank : chosen === 'session' ? say(x.form.goSession, { time: hour }) : chosen === 'own' && hasAmount(target) ? say(x.form.goOwn, { rate: target.replace(/\.$/, '') }) : x.form.go;
  const key = (tone?: 'black') => (
    <Key type="submit" form={id} tone={tone} busy={busy} busyLabel={x.form.sending} disabled={(to === '' || noPayFrom) && !who.isAdmin} data-testid="ask-price">
      {busy ? x.form.sending : go}
    </Key>
  );
  const shape = (value: string) => ({ '--ems': Math.max(0.745, wideEms(value)).toFixed(2) }) as CSSProperties;
  const baseField = amountField('USDT', usdt, (v) => put('BASE', v));
  const quoteField = amountField('INR', rupees, (v) => put('QUOTE', v));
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
                  setPicking(false);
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

        <div className={`${w.wide} ${s.amount}`} style={shape(baseField.value || '0')} data-on={pad === 'BASE' || undefined} data-about={(fixed === 'QUOTE' && written) || undefined} data-missing={missing === 'amount' || undefined} onClick={() => base.current?.focus()}>
          <input
            ref={base}
            {...baseField}
            style={undefined}
            inputMode={mode}
            placeholder="0"
            aria-label={x.form.amount[side]}
            aria-invalid={missing === 'amount' || undefined}
            aria-describedby={missing === 'amount' ? `${id}-missing` : undefined}
            onFocus={open('BASE')}
            enterKeyHint="go"
          />
          <i>USDT</i>
        </div>
        {missing === 'amount' ? (
          <p id={`${id}-missing`} className={s.missing} role="alert">
            {x.form.missing}
          </p>
        ) : null}

        {written || pad === 'QUOTE' ? (
          <div className={s.get}>
            <div className={s.getRow} onClick={() => quote.current?.focus()}>
              <span>{(fixed === 'QUOTE' ? x.form.exact : x.form.get)[side]}</span>
              {rupees || fixed === 'QUOTE' || pad === 'QUOTE' || rate ? (
                <span className={`${w.wide} ${s.rupees}`} style={shape(quoteField.value || '0')} data-on={pad === 'QUOTE' || undefined}>
                  ₹<input ref={quote} {...quoteField} style={undefined} inputMode={mode} placeholder="0" aria-label={x.form.rupees[side]} onFocus={open('QUOTE')} enterKeyHint="go" />
                </span>
              ) : (
                <b>{x.form.noRate}</b>
              )}
            </div>
            <p className={w.words}>{hasAmount(rupees) ? rupeesInWords(Money.parse(rupees.replace(/\.$/, ''), 'INR'), lang === 'hi' ? 'hi' : 'en') : '\u00a0'}</p>
          </div>
        ) : (
          <div className={s.quick} role="group" aria-label={x.form.quick}>
            {QUICK.map((q) => (
              <button key={q} type="button" className={s.chip} onClick={() => put('BASE', q)}>
                {groupDigits(q)}
              </button>
            ))}
          </div>
        )}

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

        <div className={s.to}>
          {fresh ? (
            <button type="button" className={s.add} onClick={() => setSecuring(true)}>
              <Plus />
              <span>
                <b>{x.form.secure}</b>
                <small>{x.form.secureNote}</small>
              </span>
            </button>
          ) : null}
          {to === '' ? (
            <button type="button" className={s.add} onClick={() => setAdding(sell ? 'bank' : 'wallet')} disabled={!who.isAdmin}>
              <Plus />
              <span>
                <b>{sell ? x.form.addBank : x.form.addWallet}</b>
                <small>{who.isAdmin ? x.form.addNote : say(x.form.admin, { name: who.clientName })}</small>
              </span>
            </button>
          ) : (
            <>
              <div className={s.place}>
                <Place sell={sell} bank={bank} wallet={wallet} label={x.form.to[side]} />
                {(sell ? banks : wallets).length > 1 ? (
                  <button type="button" className={w.text} aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
                    {x.form.change}
                  </button>
                ) : (
                  <Link className={w.text} href="/destinations">
                    {x.form.manage}
                  </Link>
                )}
              </div>
              {picking ? (
                <div className={s.places} role="radiogroup" aria-label={x.form.to[side]}>
                  {sell
                    ? banks.map((v) => (
                        <button key={v.id} type="button" role="radio" aria-checked={v.id === bank?.id} onClick={() => (setBankId(v.id), setPicking(false))}>
                          <Place sell bank={v} wallet={undefined} label={v.holderName} />
                        </button>
                      ))
                    : wallets.map((v) => (
                        <button key={v.id} type="button" role="radio" aria-checked={v.id === wallet?.id} onClick={() => (setWalletId(v.id), setPicking(false))}>
                          <Place sell={false} bank={undefined} wallet={v} label={v.label} />
                        </button>
                      ))}
                </div>
              ) : null}
              {sell ? null : noPayFrom ? (
                <button type="button" className={s.add} onClick={() => setAdding('bank')} disabled={!who.isAdmin}>
                  <Plus />
                  <span>
                    <b>{x.form.addPay}</b>
                    <small>{who.isAdmin ? x.form.payNote : say(x.form.admin, { name: who.clientName })}</small>
                  </span>
                </button>
              ) : (
                <p className={s.payFrom}>{say(banks.length + upi.length > 1 ? x.form.payFromMore : x.form.payFrom, { account: banks[0] ? `${banks[0].bankName} ••${banks[0].last4}` : upi[0]!.vpa })}</p>
              )}
            </>
          )}
        </div>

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
        <SecondFactor protection={who.protection} email={who.email} returnTo="/exchange" onDone={() => setSecuring(false)} />
      </Sheet>
      <AddDestination
        open={adding !== null}
        kind={adding ?? (sell ? 'bank' : 'wallet')}
        onClose={() => setAdding(null)}
        protection={who.protection}
        email={who.email}
        holderName={who.clientName}
        onAdded={() => setBefore(places)}
        next="exchange"
        firstOfKind={(adding ?? (sell ? 'bank' : 'wallet')) === 'bank' ? banks.length === 0 : view.destinations.wallets.length === 0}
      />
    </>
  );
}

type Bank = ExchangeView['destinations']['banks'][number];
type Wallet = ExchangeView['destinations']['wallets'][number];

/** Where the money lands: the bank's own tile, or Tether's, its name and its last digits. */
function Place({ sell, bank, wallet, label }: { sell: boolean; bank: Bank | undefined; wallet: Wallet | undefined; label: string }) {
  return (
    <>
      {sell && bank ? <BankMark ifsc={bank.ifsc} name={bank.bankName} size={34} /> : <TetherMark size={34} />}
      <span className={s.placeText}>
        <small>{label}</small>
        <b>{sell && bank ? `${bank.bankName} ••${bank.last4}` : wallet ? shortenAddress(wallet.address, 6, 6) : ''}</b>
      </span>
    </>
  );
}

const Plus = () => (
  <span className={s.plus} aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
      <path d="M10 3v14M3 10h14" />
    </svg>
  </span>
);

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
