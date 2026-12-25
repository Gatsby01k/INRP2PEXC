'use client';

import { type CSSProperties, useId } from 'react';
import { type Direction, Money } from '@inrp2p/kernel';
import { rupeesInWords } from '@inrp2p/ui/format';
import { amountField } from '../../../components/amount-field.ts';
import { wideEms, wordsEms } from '../../../components/figure.ts';
import { Dots } from '../../../components/window/Dots.tsx';
import heroWideMatch from '../../../components/window/img/hero-wide-match.webp';
import heroWide from '../../../components/window/img/hero-wide.webp';
import kit from '../../../components/window/img/window-kit.webp';
import smile from '../../../components/window/img/window-smile.webp';
import { Tick } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { HomeWords } from '../../../content/window/home.ts';
import type { Lang } from '../../../i18n/lang.ts';
import { type AlertOffer, RateAlert } from '../../(public)/_landing/alert/RateAlert.tsx';
import { marketEstimate } from '../../(public)/_landing/estimate.ts';
import { useHomeDeal } from './HomeDeal.tsx';
import h from './home.module.css';

/** The ways rupees reach a bank in India, as the banks name them. */
const RAILS = ['UPI', 'IMPS', 'NEFT', 'RTGS'];

/** Up to this width in em the amount in words is one line in the hand (`.inWords`); a longer one may take two. */
const ONE_LINE = 25;

export type Rates = Readonly<Record<Direction, string | null>>;

/**
 * The home page's first screen: Bhai at his window, the market's rate over him in lights, and the slip already written.
 * The slip is the converter — type another amount, turn it to buying — and its key asks for that very deal
 * (`HomeDeal.tsx`, which the strip at the foot of a phone's screen and the page's last key read as well).
 *
 * In the hand the window stands low, as it does on the guides and in the workspace: what the slip comes to, what makes it
 * safe and its key are on the first screen of a small phone too (D-52). A computer has the whole drawing. Under the keys
 * is one quiet way for whoever is not ready to deal: a price to be told of on Telegram (ADR 0056).
 *
 * Everything is in the server's HTML, with the rate it had; once the page runs, the reading the rest of the site shares,
 * as soon as it is the later one, keeps both the sign and the slip at the market's. On India's match days he wears the
 * kit, the sign names the match, and one key leads to the game.
 */
export function HomeHero({ words, lang, serial, match, gameHref, alert }: { words: HomeWords['hero']; lang: Lang; serial: string; match: string | null; gameHref: string; alert: AlertOffer | null }) {
  const { direction, side, amount, missing, rate, estimate, go, href, input, type, turn, request } = useHomeDeal();
  const amountId = useId();
  const errorId = useId();
  const inWords = estimate ? rupeesInWords(Money.parse(estimate.rupees.replaceAll(',', ''), 'INR'), lang === 'hi' ? 'hi' : 'en') : '';
  const sign = match ?? (rate ? `1 USDT = ₹${marketEstimate('1', rate)?.rate ?? rate}` : 'USDT = RUPEES');
  const rails = (
    <p className={h.rails}>
      <span>{words.rails}</span>
      {RAILS.map((r) => (
        <span key={r}>{r}</span>
      ))}
    </p>
  );
  const waiting = (wall: boolean) => (alert && rate ? <RateAlert direction={direction} rate={rate} amount={amount} offer={alert} onWall={wall} className={h.waiting} /> : null);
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
          <img className={h.picture} src={(match ? kit : smile).src} width={390} height={200} alt={words.picture} fetchPriority="high" />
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
          <a className={w.key} data-tone="black" href={href} onClick={request} data-deal-key="">
            {go}
          </a>
          <button type="button" className={w.key} data-tone="paper" onClick={turn}>
            {words.turnShort[side === 'sell' ? 'buy' : 'sell']}
          </button>
          {bat}
        </div>
        {waiting(true)}
        {rails}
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
                {...amountField('USDT', amount, type)}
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
                <span className={`${w.words} ${h.inWords}`} style={{ '--ems': wordsEms(inWords).toFixed(2) } as CSSProperties} data-line={wordsEms(inWords) <= ONE_LINE || undefined}>
                  {inWords}
                </span>
              </>
            ) : rate ? (
              <span className={`${w.wide} ${h.get}`} style={{ '--ems': wideEms('0', true).toFixed(2) } as CSSProperties} data-empty="">
                ₹0
              </span>
            ) : (
              <span className={h.noRate}>{words.noRate}</span>
            )}
          </output>
          <p className={h.note}>
            {rate ? (
              <>
                {words.note.about} <span>{words.note.held}</span>
              </>
            ) : (
              words.noRateNote
            )}
          </p>
          <p className={h.promise}>
            <Tick />
            {words.promise[side]}
          </p>
          <div className={h.slipKeys}>
            <a className={w.key} href={href} onClick={request} data-testid="home-go" data-deal-key="">
              {go}
            </a>
            <div className={h.pair}>
              <button type="button" className={w.key} data-tone="paper" data-size="md" onClick={turn}>
                {match ? words.turnShort[side === 'sell' ? 'buy' : 'sell'] : words.turn[side === 'sell' ? 'buy' : 'sell']}
              </button>
              {bat}
            </div>
            {waiting(false)}
            {rails}
          </div>
        </div>
        <span className={`${w.zig} ${h.heroZig}`} aria-hidden="true" />
      </div>
    </section>
  );
}
