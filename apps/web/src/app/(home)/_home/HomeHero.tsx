'use client';

import { type CSSProperties, type MouseEvent, useId, useRef, useState } from 'react';
import { type Direction, Money } from '@inrp2p/kernel';
import { groupDigits, rupeesInWords } from '@inrp2p/ui/format';
import { amountField } from '../../../components/amount-field.ts';
import { wideEms } from '../../../components/figure.ts';
import { Dots } from '../../../components/window/Dots.tsx';
import heroMatch from '../../../components/window/img/hero-match.webp';
import heroWideMatch from '../../../components/window/img/hero-wide-match.webp';
import heroWide from '../../../components/window/img/hero-wide.webp';
import hero from '../../../components/window/img/hero.webp';
import w from '../../../components/window/window.module.css';
import type { HomeWords } from '../../../content/window/home.ts';
import { type Lang, say } from '../../../i18n/lang.ts';
import { marketEstimate } from '../../(public)/_landing/estimate.ts';
import { type OpenedMarket, rateFor, useMarketSince } from '../../(public)/_landing/market.ts';
import { requestHref } from '../../(public)/_landing/request.ts';
import h from './home.module.css';

/** The amount the slip opens with: enough to show what a sale comes to, and nobody's first deal is too small for it. */
const FIRST_AMOUNT = '500';
/** The ways rupees reach a bank in India, as the banks name them. */
const RAILS = ['UPI', 'IMPS', 'NEFT', 'RTGS'];

export type Rates = Readonly<Record<Direction, string | null>>;

/**
 * The home page's first screen: Bhai at his window, the market's rate over him in lights, and the slip already written.
 * The slip is the converter — type another amount, turn it to buying — and its key asks for that very deal.
 *
 * Everything is in the server's HTML, with the rate it had (`rates`); once the page runs, the reading the rest of the
 * site shares, as soon as it is the later one, keeps both the sign and the slip at the market's. On India's match days
 * he wears the kit, the sign names the match, and one key leads to the game.
 */
export function HomeHero({ words, lang, rates, serial, match, appOrigin, gameHref }: { words: HomeWords['hero']; lang: Lang; rates: OpenedMarket | null; serial: string; match: string | null; appOrigin: string; gameHref: string }) {
  const [direction, setDirection] = useState<Direction>('SELL_USDT');
  const [amount, setAmount] = useState(FIRST_AMOUNT);
  const [missing, setMissing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const amountId = useId();
  const errorId = useId();
  const rate = rateFor(useMarketSince(rates), direction);
  const estimate = marketEstimate(amount, rate);
  const side = direction === 'SELL_USDT' ? 'sell' : 'buy';
  const has = /[1-9]/.test(amount);
  const [whole = '0', fraction] = amount.split('.');
  const shown = `${groupDigits(whole || '0')}${fraction ? `.${fraction}` : ''}`;
  // The key names the amount while it has room to; past that the slip beside it says it alone.
  const go = has && shown.length <= 12 ? say(words.go[side], { amount: shown }) : words.turnShort[side];
  const href = `${requestHref(appOrigin, direction, amount)}${lang === 'en' ? '' : `&lang=${lang}`}`;
  const sign = match ?? (rate ? `1 USDT = ₹${marketEstimate('1', rate)?.rate ?? rate}` : 'USDT = RUPEES');

  // A request with no amount stays here: the slip says what is missing, and the field has the caret.
  const request = (e: MouseEvent<HTMLAnchorElement>) => {
    if (has) return;
    e.preventDefault();
    setMissing(true);
    input.current?.focus();
  };
  const turn = () => {
    setDirection(direction === 'SELL_USDT' ? 'BUY_USDT' : 'SELL_USDT');
    setMissing(false);
  };
  const bat = match ? (
    <a className={`${w.key} ${h.bat}`} data-size="md" href={gameHref}>
      {words.bat}
    </a>
  ) : null;

  return (
    <section className={h.hero} aria-labelledby="home-title" data-match={match ? '' : undefined} data-testid="home-hero">
      <div className={h.scene}>
        <span className={h.sill} aria-hidden="true" />
        <picture>
          <source media="(min-width: 640px)" srcSet={(match ? heroWideMatch : heroWide).src} width={1000} height={600} />
          <img className={h.picture} src={(match ? heroMatch : hero).src} width={390} height={410} alt={words.picture} fetchPriority="high" />
        </picture>
        <span className={h.sign} aria-hidden="true">
          <Dots text={sign} cols={106} rows={11} />
        </span>
      </div>

      <div className={h.say}>
        <p className={h.slogan}>
          <span>{words.slogan[0]}</span>
          <span>{words.slogan[1]}</span>
          <span className={`${h.second} ${w.hindi}`} lang={lang === 'hi' ? 'en' : 'hi'}>
            {lang === 'hi' ? 'Give USDT, get rupees.' : 'USDT दो, रुपये लो।'}
          </span>
        </p>
        <p className={h.lede}>{words.lede}</p>
        <div className={h.keys}>
          <a className={w.key} data-tone="black" href={href} onClick={request}>
            {go}
          </a>
          <button type="button" className={w.key} data-tone="paper" onClick={turn}>
            {words.turnShort[side === 'sell' ? 'buy' : 'sell']}
          </button>
          {bat}
        </div>
        <p className={h.rails}>
          <span>{words.rails}</span>
          {RAILS.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </p>
      </div>

      <div className={`${w.slip} ${h.slip}`} data-testid="home-slip">
        {/* Turned round, the slip prints itself again. */}
        <div key={direction} className={h.printed}>
          <div className={w.head}>
            <h1 id="home-title" className={`${w.title} ${h.title}`}>
              {words.title[side]}
            </h1>
            <span className={w.serial} aria-hidden="true">
              {serial}
            </span>
          </div>
          <label className={h.amount} htmlFor={amountId} data-missing={missing || undefined}>
            <span>{words.amount[side]}</span>
            <span className={h.typed}>
              <input
                ref={input}
                id={amountId}
                spellCheck={false}
                placeholder="0"
                {...amountField('USDT', amount, (v) => {
                  setAmount(v);
                  if (/[1-9]/.test(v)) setMissing(false);
                })}
                aria-invalid={missing || undefined}
                aria-describedby={missing ? errorId : undefined}
              />
              <i>USDT</i>
            </span>
          </label>
          {missing ? (
            <p id={errorId} className={h.missing} role="alert">
              {words.empty}
            </p>
          ) : null}
          <output className={h.result} htmlFor={amountId}>
            <span className="ix-visually-hidden">{words.get[side]} </span>
            {estimate ? (
              <>
                <span className={`${w.wide} ${h.get}`} style={{ '--ems': wideEms(estimate.rupees, true).toFixed(2) } as CSSProperties}>
                  ₹{estimate.rupees}
                </span>
                <span className={w.words}>{rupeesInWords(Money.parse(estimate.rupees.replaceAll(',', ''), 'INR'), lang === 'hi' ? 'hi' : 'en')}</span>
              </>
            ) : rate ? (
              <span className={`${w.wide} ${h.get}`} style={{ '--ems': wideEms('0', true).toFixed(2) } as CSSProperties} data-empty="">
                ₹0
              </span>
            ) : (
              <span className={h.noRate}>{words.noRate}</span>
            )}
          </output>
          <p className={h.note}>{rate ? words.note : words.noRateNote}</p>
          <div className={h.slipKeys}>
            <a className={w.key} href={href} onClick={request} data-testid="home-go">
              {go}
            </a>
            <div className={h.pair}>
              <button type="button" className={w.key} data-tone="paper" data-size="md" onClick={turn}>
                {match ? words.turnShort[side === 'sell' ? 'buy' : 'sell'] : words.turn[side === 'sell' ? 'buy' : 'sell']}
              </button>
              {bat}
            </div>
          </div>
        </div>
        <span className={`${w.zig} ${h.heroZig}`} aria-hidden="true" />
      </div>
    </section>
  );
}
