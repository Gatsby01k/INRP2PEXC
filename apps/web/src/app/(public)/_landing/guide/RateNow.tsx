import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import type { Direction } from '@inrp2p/kernel';
import { dayOf } from '@inrp2p/robot/super-over';
import { formatIstDateTime, groupDigits, groupRupees } from '@inrp2p/ui/format';
import w from '../../../../components/window/window.module.css';
import { type RateLabels, RATE_TABLE, pageForPath, withTerms } from '../../../../content/site.ts';
import type { HomeWords } from '../../../../content/window/home.ts';
import type { RateNow } from '../../../../server/live-page.ts';
import { formatDay } from '../../../../server/premium-math.ts';
import { type RateDay, cutToPaisa, fillFigures, priceText, rupeesFor, usdtFor } from '../../../../server/rate-figures.ts';
import { PREMIUM_PAGE_PATH } from '../../../../server/surface.ts';
import { MarketNow } from './MarketNow.tsx';
import g from './guide.module.css';

/**
 * First on a rate guide's slip: the market's rate as the page was opened, in the HTML itself and in its place — the
 * figure the search was for, readable before any script runs (`MarketNow` keeps it current after) — and under it what the
 * visitor does with it. Without a fresh reference the slip says who tells the price, in the home page's words.
 */
export function RateLine({ now, direction, labels, none, children }: { now: RateNow | null; direction: Direction; labels: RateLabels; none: Pick<HomeWords['hero'], 'noRate' | 'noRateNote'>; children: ReactNode }) {
  if (!now) {
    return (
      <>
        <p className={g.unknown}>
          <b>{none.noRate}</b> <span>{none.noRateNote}</span>
        </p>
        {children}
      </>
    );
  }
  const { title, sell, buy, note, per } = labels;
  return (
    <MarketNow direction={direction} opened={now.opened} labels={{ title, sell, buy, note, per: per[direction] }}>
      {children}
    </MarketNow>
  );
}

/**
 * What the dollar's rate leaves out: the example amount at India's rate, the part of it a converter that shows the dollar
 * would have had, and the piece torn off — drawn to scale. Only while India pays clearly more (`rateFigures`).
 */
export function RateGap({ now, labels }: { now: RateNow; labels: RateLabels['gap'] }) {
  const { more, worth, dollarWorth } = now.figures;
  if (!more || !worth || !dollarWorth) return null;
  const plain = (rupees: string): number => Number(rupees.replace(/\D/g, ''));
  const share = `${((plain(dollarWorth) / plain(worth)) * 100).toFixed(2)}%`;
  const fill = (line: string): string => fillFigures(line, now.figures) ?? '';
  return (
    <section className={g.part} aria-labelledby="guide-gap">
      <h2 id="guide-gap">{labels.title}</h2>
      <p className={g.extra}>
        <b className={w.wide}>{more}</b> <span>{fill(labels.more)}</span>
      </p>
      <span className={g.bill} style={{ '--share': share } as CSSProperties} aria-hidden="true">
        <i />
        <i />
      </span>
      <dl className={g.two}>
        <div>
          <dt>{labels.dollar}</dt>
          <dd>{dollarWorth}</dd>
        </div>
        <div>
          <dt>{labels.india}</dt>
          <dd>{worth}</dd>
        </div>
      </dl>
      <p className={g.fine}>{fill(labels.note)}</p>
    </section>
  );
}

/**
 * A rate guide's table: the amounts people search for ("100 USDT to INR") at the market's rate now, as a real table so
 * it reads the same to a person, a screen reader and a search engine.
 */
export function RateTable({ now, direction, labels }: { now: RateNow; direction: Direction; labels: RateLabels['table'] }) {
  const copy = labels[direction];
  const rate = cutToPaisa(now.rate.micro);
  const rows = RATE_TABLE[direction].map((amount) =>
    direction === 'SELL_USDT'
      ? { from: `${groupDigits(String(amount))} USDT`, to: rupeesFor(amount, rate) }
      : { from: `₹${groupRupees(String(amount))}`, to: usdtFor(amount, rate) },
  );
  return (
    <section className={g.part} aria-labelledby="guide-table">
      <h2 id="guide-table">{copy.title}</h2>
      <table className={g.table}>
        <caption>
          {priceText(rate)} / USDT · {formatIstDateTime(now.reading.at)}
        </caption>
        <thead>
          <tr>
            <th scope="col">{copy.from}</th>
            <th scope="col">{copy.to}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.from}>
              <th scope="row">{row.from}</th>
              <td>{row.to}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={g.fine}>{labels.note}</p>
    </section>
  );
}

/** The last days of the market, newest first, each with how it moved, and the way to every day there is. */
export function RateDays({ days, at, labels }: { days: readonly RateDay[]; at: Date; labels: RateLabels['days'] }) {
  const all = pageForPath(PREMIUM_PAGE_PATH);
  const today = dayOf(at.getTime());
  return (
    <section className={g.part} aria-labelledby="guide-days">
      <h2 id="guide-days">{labels.title}</h2>
      <table className={`${g.table} ${g.days} ${g.moves}`}>
        <caption>{labels.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{labels.day}</th>
            <th scope="col">{labels.rate}</th>
            <th scope="col">{labels.change}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">
                <time dateTime={d.day}>{formatDay(d.day, true)}</time>
                {d.day === today ? <small>{labels.soFar}</small> : null}
              </th>
              <td>{d.rate}</td>
              <td>{d.change ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={g.fine}>
        {labels.note}{' '}
        {all ? (
          <Link href={all.path} prefetch={false} lang="en">
            {withTerms(all.h1)}
          </Link>
        ) : null}
      </p>
    </section>
  );
}
