'use client';

import { createContext, type MouseEvent, type ReactNode, type RefObject, useContext, useRef, useState } from 'react';
import type { Direction } from '@inrp2p/kernel';
import { groupDigits } from '@inrp2p/ui/format';
import w from '../../../components/window/window.module.css';
import type { AskedWords } from '../../../content/window/asked.ts';
import type { HomeWords } from '../../../content/window/home.ts';
import { HTML_LANG, type Lang, say } from '../../../i18n/lang.ts';
import { DealBar } from '../../(public)/_landing/bar/DealBar.tsx';
import { type MarketEstimate, marketEstimate } from '../../(public)/_landing/estimate.ts';
import { type OpenedMarket, rateFor, useMarketSince } from '../../(public)/_landing/market.ts';
import { requestHref } from '../../(public)/_landing/request.ts';
import h from './home.module.css';

/** The amount the slip opens with: enough to show what a sale comes to, and nobody's first deal is too small for it. */
const FIRST_AMOUNT = '500';

/** The one deal a visitor writes on the home page. */
interface HomeDeal {
  readonly direction: Direction;
  readonly side: 'sell' | 'buy';
  readonly amount: string;
  /** The key was pressed with no amount to ask about. */
  readonly missing: boolean;
  /** The market's rate for this side, and what the amount comes to at it. */
  readonly rate: string | null;
  readonly estimate: MarketEstimate | null;
  /** What a key that asks for this deal says, and where it leads. */
  readonly go: string;
  readonly href: string;
  readonly input: RefObject<HTMLInputElement | null>;
  readonly type: (amount: string) => void;
  readonly turn: () => void;
  readonly request: (e: MouseEvent<HTMLAnchorElement>) => void;
}

const Deal = createContext<HomeDeal | null>(null);

export function useHomeDeal(): HomeDeal {
  const deal = useContext(Deal);
  if (!deal) throw new Error('there is no deal on this page');
  return deal;
}

/**
 * The deal on the home page is one, wherever it is read (DECISIONS D-52): written on the slip at the window, kept at the
 * foot of a phone's screen while the page is read, and asked for by the last key as well. The amount somebody typed at
 * the top is what every key asks for.
 */
export function HomeDealProvider({ words, about, lang, rates, appOrigin, children }: { words: HomeWords['hero']; about: Pick<AskedWords, 'sell' | 'buy'>; lang: Lang; rates: OpenedMarket | null; appOrigin: string; children: ReactNode }) {
  const [direction, setDirection] = useState<Direction>('SELL_USDT');
  const [amount, setAmount] = useState(FIRST_AMOUNT);
  const [missing, setMissing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const rate = rateFor(useMarketSince(rates), direction);
  const estimate = marketEstimate(amount, rate);
  const side = direction === 'SELL_USDT' ? 'sell' : 'buy';
  const has = /[1-9]/.test(amount);
  const [whole = '0', fraction] = amount.split('.');
  const shown = `${groupDigits(whole || '0')}${fraction ? `.${fraction}` : ''}`;
  const deal: HomeDeal = {
    direction,
    side,
    amount,
    missing,
    rate,
    estimate,
    // The key names the amount while it has room to; past that the slip beside it says it alone.
    go: has && shown.length <= 12 ? say(words.go[side], { amount: shown }) : words.turnShort[side],
    href: `${requestHref(appOrigin, direction, amount)}${lang === 'en' ? '' : `&lang=${lang}`}`,
    input,
    type: (v) => {
      setAmount(v);
      if (/[1-9]/.test(v)) setMissing(false);
    },
    turn: () => {
      setDirection(direction === 'SELL_USDT' ? 'BUY_USDT' : 'SELL_USDT');
      setMissing(false);
    },
    // A request with no amount stays here: the slip says what is missing, and the field has the caret.
    request: (e) => {
      if (has) return;
      e.preventDefault();
      setMissing(true);
      input.current?.focus();
    },
  };
  return (
    <Deal value={deal}>
      {children}
      <DealBar
        name={words.bar}
        line={estimate ? about[side].rupeesAbout : has ? words.noRate : words.empty}
        figure={estimate ? `₹${estimate.rupees}` : undefined}
        label={deal.go}
        href={deal.href}
        lang={HTML_LANG[lang]}
        onGo={deal.request}
      />
    </Deal>
  );
}

/** The last word on the roll, and its key: the deal the visitor wrote at the top. */
export function Last({ words }: { words: HomeWords['last'] }) {
  const { go, href, request } = useHomeDeal();
  return (
    <section className={`${h.part} ${h.last}`} aria-labelledby="last-title">
      <h2 id="last-title">
        <span>{words[0]} </span>
        <span>{words[1]}</span>
      </h2>
      <a className={`${w.key} ${h.key}`} href={href} onClick={request} data-testid="home-last" data-deal-key="">
        {go}
      </a>
    </section>
  );
}
