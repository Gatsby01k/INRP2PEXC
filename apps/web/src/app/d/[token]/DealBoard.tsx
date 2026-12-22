'use client';

import type { ReactNode } from 'react';
import { Money, Rate } from '@inrp2p/kernel';
import type { ClientLinkState } from '@inrp2p/quotes';
import type { DeskPage } from '@inrp2p/traders';
import { formatRate, rupeesInWords } from '@inrp2p/ui/format';
import { DOWN, Shopfront } from '../../../components/door/Shopfront.tsx';
import { Steps } from '../../../components/door/Side.tsx';
import a from '../../../components/door/ask.module.css';
import { frameOf } from '../../../components/window/OwnWindow.tsx';
import { Serial, Slip } from '../../../components/window/Slip.tsx';
import { visorTime } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { DealOver, LinkWords } from '../../../content/window/links.ts';
import { clock, dayMonth, daysBetween, hourOf } from '../../../i18n/clock.ts';
import { type Lang, say } from '../../../i18n/lang.ts';
import { Board } from '../../(client)/_window/Board.tsx';
import { Rupees } from '../../(client)/_window/Figure.tsx';
import { DeskSlip } from '../../(client)/desks/_ui/DeskSlip.tsx';
import { legAmount } from '../../(client)/exchange/amounts.ts';

export type DealLink = ClientLinkState['link'];

/** Why the link cannot be taken, if it cannot: what the books say, or that its time ran out while it was open here. */
export function overOf(link: DealLink, left: number, mine = false): DealOver | null {
  if (link.state !== 'OPEN' && !(link.state === 'TAKEN' && mine)) return link.state;
  if (left <= 0) return 'EXPIRED';
  return link.desk.live ? null : 'CLOSED';
}

/** The trader's own window: their colour, their name in lights, and the time their deal is good for. Closed, the shutter says why. */
export function DealBoard({ link, desk, over, left, words: x, how, prices, children }: {
  link: DealLink;
  desk: DeskPage | null;
  over: DealOver | null;
  left: number;
  words: LinkWords['deal'];
  how: LinkWords['how'];
  prices: string;
  children: ReactNode;
}) {
  const side = link.direction === 'SELL_USDT' ? 'sell' : 'buy';
  const name = link.desk.displayName;
  return (
    <Board
      picture={<Shopfront frame={frameOf(desk?.deskNo ?? null)} name={name} words={over ? null : visorTime(left)} down={over ? DOWN.closed : DOWN.open} paint={over ? x.shut[over] : name} />}
      left={<Steps title={how.title} lines={how[side].map(([line, note]) => [line, say(note, { who: name })] as const)} />}
      right={
        <DeskSlip name={name} desk={desk} words={x.desk}>
          {over ? null : (
            <a className={w.key} data-tone="paper" data-size="md" href={prices}>
              {x.desk.prices}
            </a>
          )}
        </DeskSlip>
      }
    >
      {children}
    </Board>
  );
}

/** The deal itself on the trader's slip: what it comes to, and under `children` the way to take it. */
export function DealSlip({ link, now, words: x, lang, children }: { link: DealLink; now: number; words: LinkWords['deal']; lang: Lang; children: ReactNode }) {
  const side = link.direction === 'SELL_USDT' ? 'sell' : 'buy';
  const usdt = legAmount(link.base, 'USDT');
  const inr = legAmount(link.inr, 'INR');
  // In Hindi the part of the day is a word of its own, and a deal good until tomorrow needs it: दोपहर 2:41.
  const until = `${lang === 'hi' ? `${hourOf(link.expiresAt, lang).split(' ')[0]} ` : ''}${clock(link.expiresAt, lang)}`;
  return (
    <Slip tone="hatch" aria-labelledby="slip-title">
      <h1 className="ix-visually-hidden">{say(x.heading[side], { usdt, inr })}</h1>
      <div className={w.head}>
        <h2 id="slip-title" className={w.title}>
          {x.title}
        </h2>
        <Serial of={link.ref} />
      </div>
      <Rupees value={inr} />
      <p className={w.words}>{rupeesInWords(Money.parse(link.inr, 'INR'), lang === 'hi' ? 'hi' : 'en')}</p>
      <p className={a.sub}>{say(x.sub[side], { usdt })}</p>
      {children}
      <dl className={w.fields}>
        <div className={w.field}>
          <dt>{x.rate}</dt>
          <dd className={w.num}>₹{formatRate(Rate.parse(link.rate, 'CLIENT')).replace('₹', '')}</dd>
        </div>
        <div className={w.field}>
          <dt>{x.until}</dt>
          <dd className={w.num}>{daysBetween(now, link.expiresAt) === 0 ? until : `${dayMonth(link.expiresAt, lang)}, ${until}`}</dd>
        </div>
      </dl>
      <div className={w.hatch}>
        <b>{x.safe[0]}</b>
        {say(x.safe[1], { name: link.desk.displayName })}
      </div>
    </Slip>
  );
}

/** A link nobody can use any more: why, and the trader's prices of today. */
export function OverSlip({ link, over, words: x, prices }: { link: DealLink; over: DealOver; words: LinkWords['deal']; prices: string }) {
  const name = link.desk.displayName;
  const [title, body] = x.over[over];
  return (
    <Slip aria-labelledby="slip-title">
      <div className={w.head}>
        <h1 id="slip-title" className={w.title}>
          {say(title, { name })}
        </h1>
        <Serial of={link.ref} />
      </div>
      <p className={a.say} role="status">
        {say(body, { name })}
      </p>
      <div className={a.go}>
        <a className={w.key} href={prices}>
          {say(x.prices, { name })}
        </a>
      </div>
    </Slip>
  );
}
