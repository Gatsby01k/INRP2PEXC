'use client';

import { type ReactNode, useState } from 'react';
import Link from 'next/link';
import { BankMark, TetherMark } from '../../../components/PayMarks.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { say } from '../../../i18n/lang.ts';
import type { Place, Places } from './places.ts';
import s from './slip.module.css';

export type PlaceWords = Pick<ExchangeWords['form'], 'to' | 'change' | 'manage' | 'addBank' | 'addWallet' | 'addPay' | 'addNote' | 'payNote' | 'admin' | 'payFrom' | 'payFromMore'>;

/**
 * Where a deal's money goes, on any slip that asks for a price: the bank the rupees come to, or the wallet the USDT comes
 * to and the account the rupees leave from. A person with none of their own yet is not stopped with a warning: the line
 * itself offers to add it, over the slip, which keeps its amount.
 */
export function MoneyTo({
  sell,
  places,
  value,
  onPick,
  canAdd,
  clientName,
  onAdd,
  words: x,
  children,
}: {
  sell: boolean;
  places: Places;
  /** The one chosen; empty while there is none to choose. */
  value: string;
  onPick: (id: string) => void;
  canAdd: boolean;
  clientName: string;
  onAdd: (kind: 'bank' | 'wallet') => void;
  words: PlaceWords;
  children?: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const [was, setWas] = useState(sell);
  // The other way round the slip is about other accounts: a list left open would be the wrong one.
  if (was !== sell) {
    setWas(sell);
    setPicking(false);
  }
  const options = sell ? places.banks : places.wallets;
  const chosen = options.find((o) => o.id === value);
  const label = x.to[sell ? 'sell' : 'buy'];
  const { payFrom } = places;
  return (
    <div className={s.to}>
      {children}
      {!chosen ? (
        <AddLine title={sell ? x.addBank : x.addWallet} note={canAdd ? x.addNote : say(x.admin, { name: clientName })} disabled={!canAdd} onAdd={() => onAdd(sell ? 'bank' : 'wallet')} />
      ) : (
        <>
          <div className={s.place}>
            <PlaceLine place={chosen} label={label} />
            {options.length > 1 ? (
              <button type="button" className={w.text} aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
                {x.change}
              </button>
            ) : (
              <Link className={w.text} href="/destinations">
                {x.manage}
              </Link>
            )}
          </div>
          {picking ? (
            <div className={s.places} role="radiogroup" aria-label={label}>
              {options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={o.id === value}
                  onClick={() => {
                    onPick(o.id);
                    setPicking(false);
                  }}
                >
                  <PlaceLine place={o} label={o.meta} />
                </button>
              ))}
            </div>
          ) : null}
          {sell ? null : payFrom.length === 0 ? (
            <AddLine title={x.addPay} note={canAdd ? x.payNote : say(x.admin, { name: clientName })} disabled={!canAdd} onAdd={() => onAdd('bank')} />
          ) : (
            <p className={s.payFrom}>{say(payFrom.length > 1 ? x.payFromMore : x.payFrom, { account: payFrom[0]!.name })}</p>
          )}
        </>
      )}
    </div>
  );
}

/** The bank's own tile, or Tether's, beside its name. */
function PlaceLine({ place, label }: { place: Place; label: string }) {
  return (
    <>
      {place.bank ? <BankMark ifsc={place.bank.ifsc} name={place.bank.name} size={34} /> : <TetherMark size={34} />}
      <span className={s.placeText}>
        <small>{label}</small>
        <b>{place.name}</b>
      </span>
    </>
  );
}

/** A dashed line of the slip that is still to be filled in. */
export function AddLine({ title, note, disabled = false, onAdd }: { title: string; note: string; disabled?: boolean; onAdd: () => void }) {
  return (
    <button type="button" className={s.add} onClick={onAdd} disabled={disabled}>
      <span className={s.plus} aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
          <path d="M10 3v14M3 10h14" />
        </svg>
      </span>
      <span>
        <b>{title}</b>
        <small>{note}</small>
      </span>
    </button>
  );
}
