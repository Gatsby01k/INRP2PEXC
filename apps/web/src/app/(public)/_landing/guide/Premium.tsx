import type { CSSProperties } from 'react';
import { Rate } from '@inrp2p/kernel';
import { dayOf } from '@inrp2p/robot/super-over';
import { formatIstTime, formatRate, groupRupees } from '@inrp2p/ui/format';
import w from '../../../../components/window/window.module.css';
import { GUIDES } from '../../../../content/site.ts';
import { type OverDollar, PREMIUM_DAYS, PREMIUM_LICENSE_URL, type PremiumDay, type PremiumNow, type PremiumReading, premiumReading } from '../../../../server/premium.ts';
import { extraRupees, formatDay, formatPremium, toPaisa } from '../../../../server/premium-math.ts';
import { PREMIUM_CSV_PATH } from '../../../../server/surface.ts';
import g from './guide.module.css';

/** The amount the difference between two prices is worked out on, in USDT. */
const SAMPLE_USDT = 1_000;
/** The days the table lists, newest first; the chart has the last `PREMIUM_DAYS`, and the CSV every day there is. */
const TABLE_DAYS = 10;
/** The chart's scale: a line at every so many hundredths of a percent. */
const SCALE = 500;

const copy = GUIDES.premium;
const rupees = (micro: bigint): string => formatRate(Rate.ofMicro(toPaisa(micro), 'REFERENCE'));
const hundredths = (market: OverDollar | null): number | null => (market ? Number(market.hundredths) : null);

function signedRupees(whole: bigint): string {
  const abs = whole < 0n ? -whole : whole;
  return `${whole < 0n ? '−' : '+'}₹${groupRupees(abs.toString())}`;
}

/** What `SAMPLE_USDT` brings at one price over another, between the prices as they are shown, so it adds up on paper. */
const moreFor = (micro: bigint, than: bigint): string => signedRupees(extraRupees(toPaisa(micro), toPaisa(than), SAMPLE_USDT));

/**
 * First on the premium page's slip: the premium now, in the HTML itself — the figure a search for India's USDT premium
 * is for, readable before any script runs. It is the P2P market's, with the exchanges' under it; while the P2P market
 * cannot be read, theirs is the one there is, and it says whose it is. Nothing is drawn without a fresh market rate and a
 * dollar to measure it against. Given the page's `reading` it is drawn in its place; without one it reads it itself.
 */
export async function PremiumLine({ reading }: { reading?: PremiumReading | null }) {
  const now = (reading === undefined ? await premiumReading() : reading)?.now;
  const first = now?.p2p ?? now?.exchanges;
  if (!now || !first) return null;
  const figure = formatPremium(first.hundredths);
  return (
    <>
      <p className={g.now}>
        <span>{now.p2p ? copy.now : copy.nowExchanges}</span>
        <time dateTime={now.at.toISOString()}>{formatIstTime(now.at)}</time>
        <b className={`${w.wide} ${g.figure}`} style={{ '--ems': (figure.length * 0.7).toFixed(2) } as CSSProperties} data-premium={first.hundredths.toString()}>
          {figure}
        </b>
        <span className={g.unit}>{copy.over}</span>
      </p>
      {now.p2p && now.exchanges ? (
        <p className={g.other}>
          <span>{copy.exchanges}</span> <b>{formatPremium(now.exchanges.hundredths)}</b>
        </p>
      ) : null}
    </>
  );
}

/** One USDT on India's two markets and one dollar, a price a row, and under a market's row how far over the dollar it is. */
function Prices({ now }: { now: PremiumNow }) {
  const most = Math.max(1, hundredths(now.p2p) ?? 0, hundredths(now.exchanges) ?? 0);
  const row = (name: string, key: 'p2p' | 'exchanges') => {
    const market = now[key];
    return market ? (
      <div data-market={key} style={{ '--over': `${((Math.max(0, Number(market.hundredths)) / most) * 100).toFixed(1)}%` } as CSSProperties}>
        <dt>{name}</dt>
        <dd>{rupees(market.micro)}</dd>
        <dd>
          <b>{formatPremium(market.hundredths)}</b> <span className="ix-visually-hidden">{copy.over}</span>
        </dd>
      </div>
    ) : null;
  };
  return (
    <>
      <p className={g.heads} aria-hidden="true">
        <span>{copy.price}</span>
        <span>{copy.over}</span>
      </p>
      <dl className={g.prices}>
        {row(copy.p2p, 'p2p')}
        {row(copy.exchanges, 'exchanges')}
        <div>
          <dt>
            {copy.dollar}
            <small>
              {copy.dollarNote} · {formatDay(now.dollar.date)}
            </small>
          </dt>
          <dd>{rupees(now.dollar.micro)}</dd>
        </div>
      </dl>
    </>
  );
}

/** A market's highest and lowest day, and the first of its days; null when it has none. */
function range(days: readonly PremiumDay[], key: 'p2p' | 'exchanges') {
  const known = days.flatMap((d) => (d[key] ? [{ day: d.day, hundredths: d[key].hundredths }] : []));
  if (known.length === 0) return null;
  return {
    since: known[0]!.day,
    high: known.reduce((a, b) => (b.hundredths > a.hundredths ? b : a)),
    low: known.reduce((a, b) => (b.hundredths < a.hundredths ? b : a)),
  };
}

/**
 * The last recorded days, a column each: how far over the dollar the exchanges stood, and on top of it, in orange, how
 * much further the P2P market did. The foot is the dollar. A day the P2P market stood under the exchanges, or the only one
 * read, has a mark at its height instead of a top. A column under the pointer says its own day. The key under it has each
 * market's highest and lowest day of the whole `record`.
 */
function Chart({ record }: { record: readonly PremiumDay[] }) {
  const days = record.slice(-PREMIUM_DAYS);
  const values = days.flatMap((d) => [hundredths(d.p2p), hundredths(d.exchanges)]).filter((v) => v !== null);
  const top = Math.max(0, ...values);
  const foot = Math.min(0, ...values);
  const height = (v: number): number => ((v - foot) / (top - foot || 1)) * 100;
  const pct = (v: number): string => `${Number(v.toFixed(2))}%`;
  const lines = Array.from({ length: Math.floor(top / SCALE) }, (_, i) => (i + 1) * SCALE);
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const markets = ([['p2p', copy.p2p], ['exchanges', copy.exchanges]] as const).flatMap(([key, name]) => {
    const of = range(record, key);
    return of ? [{ key, name, ...of }] : [];
  });
  // A day of the record is named with its year once that is a year ago: by then its day and month alone are another's.
  const yearAgo = `${Number(last.day.slice(0, 4)) - 1}${last.day.slice(4)}`;
  const dated = (day: string): string => formatDay(day, day <= yearAgo);
  const said = markets.map((m) => `${m.name} ${copy.since} ${formatDay(m.since, true)}: ${formatPremium(m.low.hundredths)} to ${formatPremium(m.high.hundredths)}`);
  return (
    <figure className={g.chart}>
      <figcaption>{copy.chart}</figcaption>
      <div className={g.plot} role="img" aria-label={`${copy.chart}, ${formatDay(first.day, true)} to ${formatDay(last.day, true)}. ${said.join('. ')}.`} style={{ '--zero': pct(height(0)) } as CSSProperties}>
        {lines.map((v) => (
          <i key={v} style={{ '--y': pct(height(v)) } as CSSProperties}>
            <b>{v / 100}%</b>
          </i>
        ))}
        {days.map((d, i) => {
          const [p2p, exchanges] = [hundredths(d.p2p), hundredths(d.exchanges)];
          const base = exchanges === null ? null : { from: height(Math.min(0, exchanges)), to: height(Math.max(0, exchanges)) };
          // Where the P2P market's part begins: on the exchanges', when it stands higher; otherwise it is a mark at its height.
          const on = p2p !== null && base && height(p2p) > base.to ? base.to : null;
          const place: Record<string, string> = {
            '--x': String(Math.round((i / Math.max(1, days.length - 1)) * 100)),
            ...(base ? { '--eb': pct(base.from), '--eh': pct(base.to - base.from) } : {}),
            ...(p2p === null ? {} : { '--pb': pct(on ?? height(p2p)), '--ph': pct(on === null ? 0 : height(p2p) - on) }),
          };
          return (
            <span key={d.day} data-p2p={p2p === null ? undefined : ''} style={place as CSSProperties}>
              <small>
                <b>{formatDay(d.day, true)}</b>
                {d.p2p ? `\n${copy.table.p2p} ${formatPremium(d.p2p.hundredths)}` : ''}
                {d.exchanges ? `\n${copy.table.exchanges} ${formatPremium(d.exchanges.hundredths)}` : ''}
              </small>
            </span>
          );
        })}
      </div>
      <p className={g.axis} aria-hidden="true">
        <span>{formatDay(first.day)}</span>
        <span>{formatDay(last.day)}</span>
      </p>
      <table className={g.key}>
        <thead>
          <tr>
            <th scope="col">
              <span className="ix-visually-hidden">{copy.market}</span>
            </th>
            <th scope="col">{copy.high}</th>
            <th scope="col">{copy.low}</th>
          </tr>
        </thead>
        <tbody>
          {markets.map((m) => (
            <tr key={m.key} data-market={m.key}>
              <th scope="row">
                {m.name}{' '}
                <small>
                  {copy.since} {dated(m.since)}
                </small>
              </th>
              {[m.high, m.low].map((d, i) => (
                <td key={i}>
                  {formatPremium(d.hundredths)} <small>{dated(d.day)}</small>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** The last days, newest first: each market's average and how far over the dollar it was, and the dollar it is over. */
function Days({ days, today }: { days: readonly PremiumDay[]; today: string }) {
  const cell = (market: OverDollar | null) => (
    <td>
      {market ? (
        <>
          {rupees(market.micro)} <small>{formatPremium(market.hundredths)}</small>
        </>
      ) : (
        '—'
      )}
    </td>
  );
  return (
    <table className={`${g.table} ${g.days} ${g.markets}`}>
      <caption>{copy.table.caption}</caption>
      <thead>
        <tr>
          <th scope="col">{copy.table.day}</th>
          <th scope="col">{copy.table.p2p}</th>
          <th scope="col">{copy.table.exchanges}</th>
          <th scope="col">{copy.table.dollar}</th>
        </tr>
      </thead>
      <tbody>
        {days.map((d) => (
          <tr key={d.day}>
            <th scope="row">
              <time dateTime={d.day}>{formatDay(d.day)}</time> {d.day === today ? <small>{copy.table.today}</small> : null}
            </th>
            {cell(d.p2p)}
            {cell(d.exchanges)}
            <td>{rupees(d.dollar.micro)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The premium page's form, first on its paper: what one USDT costs on India's P2P market, on its exchanges and as a
 * dollar, and what the difference comes to for a seller — then every recorded day as a chart, the last ones as a table,
 * whose figures they are, and the CSV to cite them from. All of it from the two markets and the ECB; nothing is drawn
 * that has no figure behind it. `reading` as `PremiumLine` has it.
 */
export async function PremiumBoard({ reading: known, sellHref }: { reading?: PremiumReading | null; sellHref: string }) {
  const reading = known === undefined ? await premiumReading() : known;
  if (!reading) return null;
  const { now, days } = reading;
  const recent = [...days].reverse().slice(0, TABLE_DAYS);
  return (
    <section className={g.part} aria-labelledby="premium-title" data-own-rate="">
      <h2 id="premium-title">{copy.title}</h2>
      {now ? <Prices now={now} /> : null}
      {now?.p2p ? (
        <dl className={g.facts}>
          {now.exchanges ? (
            <div>
              <dt>{copy.overExchanges}</dt>
              <dd>{moreFor(now.p2p.micro, now.exchanges.micro)}</dd>
              <small>{copy.overNote}</small>
            </div>
          ) : null}
          <div>
            <dt>{copy.overDollar}</dt>
            <dd>{moreFor(now.p2p.micro, now.dollar.micro)}</dd>
            <small>{copy.overNote}</small>
          </div>
        </dl>
      ) : null}

      {days.length > 1 ? <Chart record={days} /> : null}
      {recent.length > 0 ? <Days days={recent} today={dayOf(Date.now())} /> : null}

      <div className={g.cite}>
        <p className={g.fine}>
          {copy.note} {copy.cite}{' '}
          {/* `rel="license"`: the licence as Creative Commons asks it to be marked, the same one the data names. */}
          <a href={PREMIUM_LICENSE_URL} rel="license">
            {copy.license}
          </a>
          .{' '}
          <a href={PREMIUM_CSV_PATH} download>
            {copy.csv}
          </a>
        </p>
        <a className={w.key} data-size="md" href={sellHref}>
          {copy.sell}
        </a>
      </div>
    </section>
  );
}
