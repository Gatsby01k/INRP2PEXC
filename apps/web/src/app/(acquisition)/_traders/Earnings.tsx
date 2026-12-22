'use client';

import { type CSSProperties, useId, useState } from 'react';
import { groupDigits, groupRupees } from '@inrp2p/ui/format';
import { wideEms } from '../../../components/figure.ts';
import w from '../../../components/window/window.module.css';
import { type OwnDeskCopy, TRADER_TERMS } from '../../../content/site.ts';
import { marketMid, midText, useMarket } from '../../(public)/_landing/market.ts';
import { OwnFront } from './OwnFront.tsx';
import t from './traders.module.css';

/** Whole USDT and whole rupees, each grouped as the rest of the site groups them (D-11). */
const digits = (n: number): string => String(Math.max(0, Math.round(n)));
const whole = (n: number): string => groupDigits(digits(n));
const rupees = (n: number): string => groupRupees(digits(n));

/** A percentage the way a trader says it: `6%`, `5.75%`. */
const pct = (n: number): string => `${Number(n.toFixed(2))}%`;

/** One question of the example: what is asked, and the answers to pick from, printed on the slip as boxes to mark. */
function Pick({ name, legend, options, at, onPick }: { name: string; legend: string; options: readonly { readonly key: string; readonly label: string }[]; at: number; onPick: (i: number) => void }) {
  return (
    <fieldset className={t.pick}>
      <legend>{legend}</legend>
      <div>
        {options.map((o, i) => (
          <label key={o.key}>
            <input type="radio" name={name} value={o.key} checked={at === i} onChange={() => onPick(i)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * What a trader's USDT earns: an example they set — how much USDT they hold, how often it turns over in a month, and
 * their margin over the market (the programme's band, TRADER_TERMS) — and what they keep of it after INRP2P's fee, in
 * rupees at the market's own rate (ADR 0025's reference, read once for the page) or, without one, in USDT. Bhai, in the
 * window the slip comes out of, wears the margin on his visor.
 *
 * Every figure here is the example's arithmetic on the trader's own choices: the margin is the price they set, the fee is
 * the fee policy's. Nothing is anybody's record. The first render — the server's — is the example's starting point in
 * USDT; the market's rate fills in rupees once it is read.
 */
export function Earnings({ copy }: { copy: OwnDeskCopy['earnings'] }) {
  const id = useId();
  const { low, typical, high } = TRADER_TERMS.margin;
  const margins: readonly number[] = [low, typical, high];
  const [amount, setAmount] = useState<number>(copy.amounts[1] ?? copy.amounts[0] ?? 10_000);
  const [turnsAt, setTurnsAt] = useState(1);
  const [margin, setMargin] = useState<number>(typical);
  const mid = marketMid(useMarket());

  const turnover = amount * (copy.turnOptions[turnsAt]?.perMonth ?? 1);
  const fee = TRADER_TERMS.feeBps / 100;
  const keepUsdt = (turnover * (margin - fee)) / 100;
  const figure = mid ? rupees(keepUsdt * mid) : whole(keepUsdt);

  return (
    <div className={t.earnings} data-estimate="">
      <OwnFront frame="blue" words={`+${margin}%`} className={t.earningsWindow} />
      <div className={t.counter} />
      <div className={`${w.slip} ${t.example}`}>
        <div className={t.exampleHead}>
          <h3>{copy.title}</h3>
          {mid ? (
            <span>
              <span className="ix-visually-hidden">{copy.live} </span>₹{midText(mid)}
            </span>
          ) : null}
        </div>
        <Pick name={`${id}-amount`} legend={copy.liquidity} options={copy.amounts.map((a) => ({ key: String(a), label: whole(a) }))} at={copy.amounts.indexOf(amount)} onPick={(i) => setAmount(copy.amounts[i] ?? amount)} />
        <Pick name={`${id}-turns`} legend={copy.turns} options={copy.turnOptions.map((o) => ({ key: o.label, label: o.label }))} at={turnsAt} onPick={setTurnsAt} />
        <Pick name={`${id}-margin`} legend={copy.margin} options={margins.map((m) => ({ key: String(m), label: `${m}%` }))} at={margins.indexOf(margin)} onPick={(i) => setMargin(margins[i] ?? margin)} />

        <output className={t.keep} aria-live="polite">
          <span>{copy.result}</span>
          <b className={w.wide} style={{ '--ems': (mid ? wideEms(figure, true) : wideEms(figure) + 1.6).toFixed(2) } as CSSProperties}>
            {mid ? `₹${figure}` : figure}
            {mid ? null : <small> USDT</small>}
          </b>
          <span>
            {mid ? `≈ ${whole(keepUsdt)} ${copy.inUsdt} · ` : null}
            {copy.turnover} {whole(turnover)} USDT
          </span>
          {/* Of the margin, what is the trader's and what is INRP2P's, to scale. */}
          <span className={t.share} style={{ '--yours': margin - fee, '--ours': fee } as CSSProperties}>
            <span>
              {copy.yours} <b>{pct(margin - fee)}</b>
            </span>
            <span>
              {copy.ours} <b>{pct(fee)}</b>
            </span>
          </span>
        </output>
        <p className={t.exampleNote}>{copy.note}</p>
        <span className={w.zig} aria-hidden="true" />
      </div>
    </div>
  );
}
