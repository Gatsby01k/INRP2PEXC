'use client';

import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import type { DeskPagePrice } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import type { DeskWords } from '../../../../content/window/desks.ts';
import type { ExchangeWords } from '../../../../content/window/exchange.ts';
import { say } from '../../../../i18n/lang.ts';
import { robotCues } from '../../../(public)/_landing/robot/cues.ts';
import { Key } from '../../_window/Key.tsx';
import { rate as rateText, sentence, usdt as usdtText } from '../../desk/_ui/format.ts';
import { AddPlace, useAdding } from '../../exchange/AddPlace.tsx';
import { Amounts } from '../../exchange/Amounts.tsx';
import { type Side, hasAmount, pressed } from '../../exchange/figures.ts';
import { Keypad, useThumb } from '../../exchange/Keypad.tsx';
import { MoneyTo } from '../../exchange/MoneyTo.tsx';
import type { Places } from '../../exchange/places.ts';
import type { Who } from '../../exchange/SellForm.tsx';
import s from '../../exchange/slip.module.css';
import { type Way, dealAt, mostOf, outside, plain, sizesWithin } from './deal.ts';

/** What is written on the slip so far. It outlives the slip: a price that came can be sent back for another amount. */
export interface DeskDraft {
  readonly way: Way;
  readonly fixed: Side;
  readonly amount: string;
}

const WAYS = ['SELL_USDT', 'BUY_USDT'] as const;

/**
 * The slip at a trader's window: which way, how much at the trader's own rate, and where the money goes. Both figures are
 * exact, as the rate is the trader's word and not the market's; the key asks for it to be held for this person alone.
 */
export function DeskForm({ name, prices, maxDeal, draft, onDraft, places, place, anyWallet, who, serial, pad, onPad, ask, words: x, slip }: {
  name: string;
  prices: Readonly<Record<Way, DeskPagePrice | null>>;
  /** The most this trader deals with this client at once, when it set its own limit for them. */
  maxDeal: string | null;
  draft: DeskDraft;
  onDraft: (draft: DeskDraft) => void;
  places: Places;
  /** Where the price just put aside would have paid: the slip opens on it. */
  place: string | null;
  anyWallet: boolean;
  who: Who;
  serial: string;
  pad: Side | null;
  onPad: (field: Side | null) => void;
  ask: { readonly send: (deal: DeskDraft, to: string) => void; readonly busy: boolean; readonly error: string | null };
  words: DeskWords;
  slip: Pick<ExchangeWords, 'tabs' | 'form'>;
}) {
  const { way, fixed, amount } = draft;
  const id = useId();
  const thumb = useThumb();
  const base = useRef<HTMLInputElement>(null);
  const quote = useRef<HTMLInputElement>(null);
  const [empty, setEmpty] = useState(false);
  const first = (own: Places['banks']) => (own.find((o) => o.id === place) ?? own[0])?.id ?? '';
  const [bankId, setBankId] = useState(() => first(places.banks));
  const [walletId, setWalletId] = useState(() => first(places.wallets));
  const sheet = useAdding(places.banks.length + places.wallets.length);

  const sell = way === 'SELL_USDT';
  const side = sell ? 'sell' : 'buy';
  const price = prices[way];
  const deal = price ? dealAt(way, fixed, amount, price.rate) : null;
  const known = deal !== null && typeof deal !== 'string' ? deal : null;
  const max = price ? mostOf(price.max, maxDeal) : null;
  const off = known && price && max ? outside(known.usdt, price.min, max) : null;
  const wrong = off === 'small' ? say(x.form.small, { min: usdtText(price!.min, false) }) : off === 'large' ? say(x.form.large, { max: usdtText(max!, false) }) : deal === 'tiny' ? x.form.tiny : deal === 'check' ? x.form.check : null;
  const options = sell ? places.banks : places.wallets;
  const to = (options.find((v) => v.id === (sell ? bankId : walletId)) ?? options[0])?.id ?? '';
  // Buying, the rupees leave an account of the person's own that is on file: none yet, no price is asked for (ADR 0029).
  const noPayFrom = !sell && places.payFrom.length === 0;

  const fields: Record<Side, RefObject<HTMLInputElement | null>> = { BASE: base, QUOTE: quote };
  const put = (next: Side, value: string | null) => {
    if (value === null || (value === amount && next === fixed)) return;
    onDraft({ way, fixed: next, amount: value });
    if (hasAmount(value)) setEmpty(false);
    robotCues.emit({ kind: 'value' });
  };
  const field: Side = pad ?? 'BASE';
  // The keys come up under the field that has the caret; closed, no field keeps it.
  useEffect(() => {
    if (pad === null && thumb && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  }, [pad, thumb]);

  const submit = () => {
    if (to === '' || noPayFrom) {
      if (who.isAdmin) sheet.add(to === '' && !sell ? 'wallet' : 'bank');
      return;
    }
    if (!known || wrong) {
      if (!hasAmount(amount)) setEmpty(true);
      robotCues.emit({ kind: 'problem' });
      if (thumb) onPad(fixed);
      requestAnimationFrame(() => fields[fixed].current?.focus());
      return;
    }
    ask.send(draft, to);
  };

  const go = to === '' ? (sell ? slip.form.goBank : slip.form.goWallet) : noPayFrom ? slip.form.goBank : x.form.go;
  const asking = say(x.form.asking, { name });
  const key = (tone?: 'black') => (
    <Key type="submit" form={id} tone={tone} busy={ask.busy} busyLabel={asking} disabled={(to === '' || noPayFrom) && !who.isAdmin} data-testid="ask-price">
      {ask.busy ? asking : go}
    </Key>
  );

  return (
    <>
      <form
        id={id}
        className={`${w.slip} ${s.form}`}
        aria-label={say(x.form.title, { name })}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className={w.head}>
          <div className={s.tabs} role="group" aria-label={say(x.form.title, { name })}>
            {WAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === way}
                disabled={!prices[d]}
                onClick={() => {
                  if (d === way) return;
                  onDraft({ ...draft, way: d });
                  setEmpty(false);
                  robotCues.emit({ kind: 'direction', direction: d });
                }}
              >
                {d === 'SELL_USDT' ? slip.tabs.sell : slip.tabs.buy}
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
          usdt={fixed === 'BASE' ? amount : known ? plain(Number(known.usdt).toFixed(2)) : ''}
          rupees={fixed === 'QUOTE' ? amount : known ? plain(known.inr) : ''}
          fixed={fixed}
          known={price !== null}
          onKeys={pad}
          thumb={thumb}
          missing={wrong ?? (empty ? slip.form.missing : null)}
          label={slip.form.exact[side]}
          noRate={slip.form.noRate}
          quick={price && max ? sizesWithin(price.min, max) : []}
          words={slip.form}
          base={base}
          quote={quote}
          onOpen={(f) => {
            if (thumb) onPad(f);
          }}
          onPut={put}
        />

        {price && max ? (
          <div className={s.when}>
            <p className={s.each}>
              <span>{say(x.form.each, { rate: rateText(price.rate).replace('₹', '') })}</span>
              <span>{say(x.form.limits, { min: usdtText(price.min, false), max: usdtText(max, false) })}</span>
            </p>
          </div>
        ) : null}

        <MoneyTo sell={sell} places={places} value={to} onPick={sell ? setBankId : setWalletId} canAdd={who.isAdmin} clientName={who.clientName} onAdd={sheet.add} words={slip.form} />

        <div className={s.go}>{key()}</div>
        {ask.error ? (
          <p className={s.missing} role="alert">
            {sentence(ask.error)}
          </p>
        ) : null}
        <p className={s.under}>{x.form.under}</p>
        <span className={w.zig} aria-hidden="true" />
      </form>
      {pad ? (
        <div className={s.keysUp}>
          <Keypad words={slip.form} point={false} onKey={(k) => put(field, pressed(field, amount, field === fixed, k))} onDelete={() => put(field, field === fixed ? amount.slice(0, -1) : '')} />
          {key('black')}
        </div>
      ) : null}
      <AddPlace sheet={sheet} sell={sell} who={who} first={{ bank: places.banks.length === 0, wallet: !anyWallet }} next="deal" />
    </>
  );
}
